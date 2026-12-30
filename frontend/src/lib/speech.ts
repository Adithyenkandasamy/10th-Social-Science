"use client";

type Listener = (activeId: string | null) => void;

const MAX_AUDIO_CACHE_ENTRIES = 60;

let currentSpeechId: string | null = null;
let activeToken = 0;
let pendingTimer: number | null = null;
let pendingVoicesHandler: (() => void) | null = null;
let currentAudio: HTMLAudioElement | null = null;
let activeFetchController: AbortController | null = null;
const listeners = new Set<Listener>();
const audioUrlCache = new Map<string, string>();
let cachedVoices: SpeechSynthesisVoice[] = [];

function notify() {
  for (const listener of listeners) {
    listener(currentSpeechId);
  }
}

function isSynthesisSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

function clearPendingVoicesWait() {
  if (pendingTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  if (pendingVoicesHandler && typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.removeEventListener?.("voiceschanged", pendingVoicesHandler);
    pendingVoicesHandler = null;
  }
}

function stopCurrentPlayback() {
  if (activeFetchController) {
    activeFetchController.abort();
    activeFetchController = null;
  }
  if (currentAudio) {
    currentAudio.onended = null;
    currentAudio.onerror = null;
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // Ignore media pause failures
    }
    currentAudio = null;
  }
  clearPendingVoicesWait();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel failures on restricted browsers
    }
  }
}

function cacheAudioUrl(cleanText: string, objectUrl: string) {
  if (audioUrlCache.has(cleanText)) {
    audioUrlCache.delete(cleanText);
  }
  audioUrlCache.set(cleanText, objectUrl);
  while (audioUrlCache.size > MAX_AUDIO_CACHE_ENTRIES) {
    const oldestKey = audioUrlCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldestUrl = audioUrlCache.get(oldestKey);
    audioUrlCache.delete(oldestKey);
    if (oldestUrl) {
      URL.revokeObjectURL(oldestUrl);
    }
  }
}

export function getCurrentSpeechId(): string | null {
  return currentSpeechId;
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    (typeof Audio !== "undefined" || isSynthesisSupported())
  );
}

function loadVoices(): SpeechSynthesisVoice[] {
  if (!isSynthesisSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  loadVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => {
    loadVoices();
  });
}

function scoreVoice(voice: SpeechSynthesisVoice): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();

  // Strongly penalize robotic Linux/system voices
  if (
    name.includes("espeak") ||
    name.includes("festival") ||
    name.includes("mbrola") ||
    name.includes("dummy")
  ) {
    return -100;
  }

  let score = 0;

  // Prefer English voices
  if (lang.startsWith("en-in")) score += 30;
  else if (lang.startsWith("en-gb")) score += 25;
  else if (lang.startsWith("en-us")) score += 22;
  else if (lang.startsWith("en")) score += 15;
  else return -50;

  // Highest priority: Google Girl / Female voices built into Chrome
  if (name.includes("google uk english female")) score += 200;
  else if (name.includes("google us english") && !name.includes("male")) score += 170;
  else if (name.includes("google") && name.includes("female")) score += 160;
  else if (name.includes("google") && !name.includes("male")) score += 140;

  // Natural / Neural Female voices (Chrome / Edge / macOS / Android)
  if (
    name.includes("natural") ||
    name.includes("neural") ||
    name.includes("online")
  ) {
    score += 70;
  }
  if (
    name.includes("female") ||
    name.includes("neerja") ||
    name.includes("sonia") ||
    name.includes("libby") ||
    name.includes("aria") ||
    name.includes("jenny") ||
    name.includes("samantha") ||
    name.includes("karen") ||
    name.includes("zira") ||
    name.includes("heera")
  ) {
    score += 60;
  }

  // Penalize explicitly male voices when user prefers a girl voice
  if (/\bmale\b|daniel|david|george|ryan|mark|prabhat/i.test(voice.name)) {
    score -= 80;
  }

  return score;
}

export function pickPreferredVoice(): SpeechSynthesisVoice | null {
  const voices = loadVoices();
  if (voices.length === 0) return null;

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -999;

  for (const voice of voices) {
    const s = scoreVoice(voice);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }
  return bestScore > -40 ? best : null;
}

export function subscribeSpeech(listener: Listener): () => void {
  listeners.add(listener);
  listener(currentSpeechId);
  return () => {
    listeners.delete(listener);
  };
}

export function stopSpeech(): void {
  activeToken += 1;
  stopCurrentPlayback();
  if (currentSpeechId !== null) {
    currentSpeechId = null;
    notify();
  }
}

function speakWithSynthesis(id: string, cleanText: string, myToken: number): void {
  const clearIfCurrent = () => {
    if (activeToken === myToken && currentSpeechId === id) {
      currentSpeechId = null;
      notify();
    }
  };

  if (!isSynthesisSupported()) {
    clearIfCurrent();
    return;
  }

  const speakNow = () => {
    if (activeToken !== myToken) return;
    const utterance = new SpeechSynthesisUtterance(cleanText);
    const voice = pickPreferredVoice();
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = "en-IN";
    }
    utterance.rate = 0.98;
    utterance.pitch = 1.04;

    utterance.onend = clearIfCurrent;
    utterance.onerror = clearIfCurrent;

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      clearIfCurrent();
    }
  };

  // Chrome sometimes populates getVoices() asynchronously after the first call
  if (loadVoices().length === 0) {
    let done = false;
    const handleVoices = () => {
      if (done) return;
      done = true;
      clearPendingVoicesWait();
      speakNow();
    };
    pendingVoicesHandler = handleVoices;
    window.speechSynthesis.addEventListener?.("voiceschanged", handleVoices);
    pendingTimer = window.setTimeout(handleVoices, 120);
  } else {
    speakNow();
  }
}

async function playNeuralAudio(id: string, cleanText: string, myToken: number): Promise<void> {
  if (typeof Audio === "undefined") {
    speakWithSynthesis(id, cleanText, myToken);
    return;
  }

  let controller: AbortController | null = null;
  try {
    let objectUrl = audioUrlCache.get(cleanText);
    if (objectUrl) {
      // Refresh LRU ordering
      audioUrlCache.delete(cleanText);
      audioUrlCache.set(cleanText, objectUrl);
    } else {
      controller = new AbortController();
      activeFetchController = controller;
      const res = await fetch("/backend/tts", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleanText }),
        signal: controller.signal,
      });
      if (activeFetchController === controller) {
        activeFetchController = null;
      }
      if (activeToken !== myToken) return;
      if (!res.ok) {
        throw new Error(`TTS request failed (${res.status})`);
      }
      const blob = await res.blob();
      if (activeToken !== myToken) return;
      if (blob.size === 0) {
        throw new Error("Empty TTS audio");
      }
      objectUrl = URL.createObjectURL(blob);
      cacheAudioUrl(cleanText, objectUrl);
    }

    if (activeToken !== myToken) return;

    const audio = new Audio(objectUrl);
    currentAudio = audio;

    const clearIfCurrent = () => {
      if (currentAudio === audio) {
        currentAudio = null;
      }
      if (activeToken === myToken && currentSpeechId === id) {
        currentSpeechId = null;
        notify();
      }
    };

    audio.onended = clearIfCurrent;
    audio.onerror = () => {
      if (currentAudio === audio) {
        currentAudio = null;
      }
      if (audioUrlCache.get(cleanText) === objectUrl) {
        audioUrlCache.delete(cleanText);
        URL.revokeObjectURL(objectUrl);
      }
      if (activeToken === myToken) {
        speakWithSynthesis(id, cleanText, myToken);
      }
    };

    await audio.play();
  } catch (err) {
    if (controller && activeFetchController === controller) {
      activeFetchController = null;
    }
    if (activeToken !== myToken) return;
    if (
      (err instanceof Error && err.name === "AbortError") ||
      controller?.signal.aborted
    ) {
      return;
    }
    speakWithSynthesis(id, cleanText, myToken);
  }
}

export function toggleSpeech(id: string, text: string): void {
  if (!isSpeechSupported()) return;
  const cleanText = text.replace(/_{2,}/g, " blank ").replace(/\s+/g, " ").trim();
  if (!cleanText) return;

  if (currentSpeechId === id) {
    stopSpeech();
    return;
  }

  const myToken = ++activeToken;
  stopCurrentPlayback();

  currentSpeechId = id;
  notify();

  void playNeuralAudio(id, cleanText, myToken);
}

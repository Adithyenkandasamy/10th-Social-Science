"use client";

type Listener = (activeId: string | null) => void;

let currentSpeechId: string | null = null;
let activeToken = 0;
let pendingTimer: number | null = null;
let pendingVoicesHandler: (() => void) | null = null;
const listeners = new Set<Listener>();
let cachedVoices: SpeechSynthesisVoice[] = [];

function notify() {
  for (const listener of listeners) {
    listener(currentSpeechId);
  }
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

export function getCurrentSpeechId(): string | null {
  return currentSpeechId;
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

function loadVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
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
  clearPendingVoicesWait();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel failures on restricted browsers
    }
  }
  if (currentSpeechId !== null) {
    currentSpeechId = null;
    notify();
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
  clearPendingVoicesWait();

  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }

  currentSpeechId = id;
  notify();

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

    const clearIfCurrent = () => {
      if (activeToken === myToken && currentSpeechId === id) {
        currentSpeechId = null;
        notify();
      }
    };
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

"use client";

type Listener = (activeId: string | null) => void;

let currentSpeechId: string | null = null;
const listeners = new Set<Listener>();

function notify() {
  for (const listener of listeners) {
    listener(currentSpeechId);
  }
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function subscribeSpeech(listener: Listener): () => void {
  listeners.add(listener);
  listener(currentSpeechId);
  return () => {
    listeners.delete(listener);
  };
}

export function stopSpeech(): void {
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
  const cleanText = text.trim();
  if (!cleanText) return;

  if (currentSpeechId === id) {
    stopSpeech();
    return;
  }

  // Stop any existing playback so only one plays at a time
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }

  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = "en-IN";
  utterance.rate = 0.96;

  currentSpeechId = id;
  notify();

  const clearIfCurrent = () => {
    if (currentSpeechId === id) {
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
}

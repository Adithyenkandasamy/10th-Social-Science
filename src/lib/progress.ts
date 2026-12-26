"use client";

export interface ChapterProgress {
  notesRead: string[];
  flashcardsDone: string[];
  mcqCorrect: string[];
  mcqAttempts: number;
  mcqHits: number;
  matchesCompleted: boolean;
  weakItems: string[];
}

export interface StudentProgressState {
  deviceId: string;
  nickname: string;
  streak: number;
  lastStudyDate: string;
  chapters: Record<string, ChapterProgress>;
}

const STORAGE_KEY = "tn10_social_progress_v1";
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayIso(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function createDeviceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `dev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyChapterProgress(): ChapterProgress {
  return {
    notesRead: [],
    flashcardsDone: [],
    mcqCorrect: [],
    mcqAttempts: 0,
    mcqHits: 0,
    matchesCompleted: false,
    weakItems: [],
  };
}

export function loadProgress(): StudentProgressState {
  if (typeof window === "undefined") {
    return {
      deviceId: "server",
      nickname: "",
      streak: 0,
      lastStudyDate: "",
      chapters: {},
    };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial: StudentProgressState = {
        deviceId: createDeviceId(),
        nickname: "",
        streak: 0,
        lastStudyDate: "",
        chapters: {},
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<StudentProgressState>;
    return {
      deviceId: parsed.deviceId || createDeviceId(),
      nickname: parsed.nickname || "",
      streak: typeof parsed.streak === "number" ? parsed.streak : 0,
      lastStudyDate: parsed.lastStudyDate || "",
      chapters: parsed.chapters || {},
    };
  } catch {
    return {
      deviceId: createDeviceId(),
      nickname: "",
      streak: 0,
      lastStudyDate: "",
      chapters: {},
    };
  }
}

function touchStreak(state: StudentProgressState): StudentProgressState {
  const today = todayIso();
  if (state.lastStudyDate === today) {
    return state;
  }
  const nextStreak = state.lastStudyDate === yesterdayIso() ? state.streak + 1 : 1;
  return {
    ...state,
    streak: nextStreak,
    lastStudyDate: today,
  };
}

async function syncToBackend(state: StudentProgressState): Promise<void> {
  if (typeof window === "undefined" || !state.deviceId) {
    return;
  }
  try {
    await fetch(`${API_BASE}/progress/${encodeURIComponent(state.deviceId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: state.nickname,
        progress: {
          streak: state.streak,
          lastStudyDate: state.lastStudyDate,
          chapters: state.chapters,
        },
      }),
    });
  } catch {
    // Offline or DB not configured; localStorage remains the source of truth.
  }
}

export function saveProgress(nextState: StudentProgressState): StudentProgressState {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    void syncToBackend(nextState);
  }
  return nextState;
}

export function setNickname(nickname: string): StudentProgressState {
  const state = loadProgress();
  return saveProgress({ ...state, nickname: nickname.trim() });
}

export function getChapterProgress(state: StudentProgressState, chapterId: string): ChapterProgress {
  return state.chapters[chapterId] || emptyChapterProgress();
}

export function markNoteRead(chapterId: string, noteId: string): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  if (current.notesRead.includes(noteId)) {
    return saveProgress(base);
  }
  return saveProgress({
    ...base,
    chapters: {
      ...base.chapters,
      [chapterId]: {
        ...current,
        notesRead: [...current.notesRead, noteId],
      },
    },
  });
}

export function markFlashcardDone(chapterId: string, eventId: string, known: boolean): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  const flashcardsDone = known
    ? Array.from(new Set([...current.flashcardsDone, eventId]))
    : current.flashcardsDone.filter((id) => id !== eventId);
  const weakItems = known
    ? current.weakItems.filter((id) => id !== eventId)
    : Array.from(new Set([...current.weakItems, eventId]));

  return saveProgress({
    ...base,
    chapters: {
      ...base.chapters,
      [chapterId]: {
        ...current,
        flashcardsDone,
        weakItems,
      },
    },
  });
}

export function recordMcqAnswer(chapterId: string, questionId: string, isCorrect: boolean): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  const mcqCorrect = isCorrect
    ? Array.from(new Set([...current.mcqCorrect, questionId]))
    : current.mcqCorrect;
  const weakItems = isCorrect
    ? current.weakItems.filter((id) => id !== questionId)
    : Array.from(new Set([...current.weakItems, questionId]));

  return saveProgress({
    ...base,
    chapters: {
      ...base.chapters,
      [chapterId]: {
        ...current,
        mcqCorrect,
        mcqAttempts: current.mcqAttempts + 1,
        mcqHits: current.mcqHits + (isCorrect ? 1 : 0),
        weakItems,
      },
    },
  });
}

export function markMatchesCompleted(chapterId: string): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  return saveProgress({
    ...base,
    chapters: {
      ...base.chapters,
      [chapterId]: {
        ...current,
        matchesCompleted: true,
      },
    },
  });
}

export function computeAccuracy(progress: ChapterProgress): number | null {
  if (progress.mcqAttempts === 0) {
    return null;
  }
  return Math.round((progress.mcqHits / progress.mcqAttempts) * 100);
}

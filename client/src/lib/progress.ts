"use client";

import { checkBackendHealth } from "@/lib/api";
import { API_BASE, getAuth } from "@/lib/auth";
import { enqueueAttempt, flushAttemptQueue } from "@/lib/syncQueue";

export interface ItemStats {
  attempts: number;
  correct: number;
  lastSeen: string;
  dueDate: string;
}

export interface ChapterProgress {
  notesRead: string[];
  flashcardsDone: string[];
  mcqCorrect: string[];
  mcqAttempts: number;
  mcqHits: number;
  matchesCompleted: boolean;
  timelineCompleted: boolean;
  mapAttempts: Record<string, number>;
  mapMistakes: string[];
  mapFound: string[];
  mapCompleted: boolean;
  writtenDone: string[];
  weakItems: string[];
  itemStats: Record<string, ItemStats>;
}

export interface StudentProgressState {
  deviceId: string;
  nickname: string;
  streak: number;
  longestStreak: number;
  lastStudyDate: string;
  freezeWeekUsed: string;
  chapters: Record<string, ChapterProgress>;
}

const STORAGE_KEY = "tn10_social_progress_v1";

function istDateString(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function addDaysIso(days: number): string {
  return istDateString(days);
}

function todayIso(): string {
  return istDateString(0);
}

function yesterdayIso(): string {
  return istDateString(-1);
}

function twoDaysAgoIso(): string {
  return istDateString(-2);
}

function currentIstWeekKey(): string {
  const [y, m, d] = todayIso().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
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
    timelineCompleted: false,
    mapAttempts: {},
    mapMistakes: [],
    mapFound: [],
    mapCompleted: false,
    writtenDone: [],
    weakItems: [],
    itemStats: {},
  };
}

function normalizeChapterProgress(raw?: Partial<ChapterProgress>): ChapterProgress {
  const base = emptyChapterProgress();
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    notesRead: raw.notesRead || [],
    flashcardsDone: raw.flashcardsDone || [],
    mcqCorrect: raw.mcqCorrect || [],
    mapAttempts: raw.mapAttempts || {},
    mapMistakes: raw.mapMistakes || [],
    mapFound: raw.mapFound || [],
    writtenDone: raw.writtenDone || [],
    weakItems: raw.weakItems || [],
    itemStats: raw.itemStats || {},
  };
}

export function loadProgress(): StudentProgressState {
  if (typeof window === "undefined") {
    return {
      deviceId: "server",
      nickname: "",
      streak: 0,
      longestStreak: 0,
      lastStudyDate: "",
      freezeWeekUsed: "",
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
        longestStreak: 0,
        lastStudyDate: "",
        freezeWeekUsed: "",
        chapters: {},
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<StudentProgressState>;
    const normalizedChapters: Record<string, ChapterProgress> = {};
    for (const [key, value] of Object.entries(parsed.chapters || {})) {
      normalizedChapters[key] = normalizeChapterProgress(value);
    }
    const streak = typeof parsed.streak === "number" ? parsed.streak : 0;
    return {
      deviceId: parsed.deviceId || createDeviceId(),
      nickname: parsed.nickname || "",
      streak,
      longestStreak: typeof parsed.longestStreak === "number" ? Math.max(parsed.longestStreak, streak) : streak,
      lastStudyDate: parsed.lastStudyDate || "",
      freezeWeekUsed: parsed.freezeWeekUsed || "",
      chapters: normalizedChapters,
    };
  } catch {
    return {
      deviceId: createDeviceId(),
      nickname: "",
      streak: 0,
      longestStreak: 0,
      lastStudyDate: "",
      freezeWeekUsed: "",
      chapters: {},
    };
  }
}

function touchStreak(state: StudentProgressState): StudentProgressState {
  const today = todayIso();
  if (state.lastStudyDate === today) {
    return state;
  }
  const weekKey = currentIstWeekKey();
  let nextStreak = 1;
  let freezeWeekUsed = state.freezeWeekUsed;

  if (state.lastStudyDate === yesterdayIso()) {
    nextStreak = state.streak + 1;
  } else if (
    state.lastStudyDate === twoDaysAgoIso() &&
    state.streak > 0 &&
    state.freezeWeekUsed !== weekKey
  ) {
    // Preserve streak with 1 weekly freeze (India time).
    nextStreak = state.streak + 1;
    freezeWeekUsed = weekKey;
  }

  return {
    ...state,
    streak: nextStreak,
    longestStreak: Math.max(state.longestStreak || 0, nextStreak),
    lastStudyDate: today,
    freezeWeekUsed,
  };
}

function updateItemStats(
  statsMap: Record<string, ItemStats>,
  itemId: string,
  isCorrect: boolean
): Record<string, ItemStats> {
  const prev = statsMap[itemId] || { attempts: 0, correct: 0, lastSeen: "", dueDate: "" };
  const attempts = prev.attempts + 1;
  const correct = prev.correct + (isCorrect ? 1 : 0);
  const dueOffset = !isCorrect ? 1 : correct >= 2 ? 7 : 3;
  return {
    ...statsMap,
    [itemId]: {
      attempts,
      correct,
      lastSeen: todayIso(),
      dueDate: addDaysIso(dueOffset),
    },
  };
}

async function syncToBackend(state: StudentProgressState): Promise<void> {
  if (typeof window === "undefined" || !navigator.onLine) {
    return;
  }
  const healthy = await checkBackendHealth();
  if (!healthy) {
    return;
  }
  const auth = getAuth();
  if (auth?.token && auth.user.role === "student") {
    try {
      await fetch(`${API_BASE}/me/progress`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify({
          streak: state.streak,
          longestStreak: state.longestStreak,
          lastStudyDate: state.lastStudyDate,
          progress: state.chapters,
        }),
      });
      return;
    } catch {
      // Offline; localStorage remains the fallback.
    }
  }

  if (!state.deviceId) return;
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

function mergeChapterProgress(local: ChapterProgress, remote?: Partial<ChapterProgress>): ChapterProgress {
  const srv = normalizeChapterProgress(remote);
  const notesRead = Array.from(new Set([...local.notesRead, ...srv.notesRead]));
  const flashcardsDone = Array.from(new Set([...local.flashcardsDone, ...srv.flashcardsDone]));
  const mcqCorrect = Array.from(new Set([...local.mcqCorrect, ...srv.mcqCorrect]));
  const writtenDone = Array.from(new Set([...local.writtenDone, ...srv.writtenDone]));
  const solvedSet = new Set([...mcqCorrect, ...flashcardsDone]);
  const weakItems = Array.from(new Set([...local.weakItems, ...srv.weakItems])).filter(
    (id) => !solvedSet.has(id)
  );

  const itemStats: Record<string, ItemStats> = { ...srv.itemStats };
  for (const [id, st] of Object.entries(local.itemStats)) {
    const existing = itemStats[id];
    if (!existing || st.lastSeen >= existing.lastSeen) {
      itemStats[id] = st;
    }
  }

  return {
    notesRead,
    flashcardsDone,
    mcqCorrect,
    mcqAttempts: Math.max(local.mcqAttempts, srv.mcqAttempts),
    mcqHits: Math.max(local.mcqHits, srv.mcqHits),
    matchesCompleted: local.matchesCompleted || srv.matchesCompleted,
    timelineCompleted: local.timelineCompleted || srv.timelineCompleted,
    mapAttempts: { ...srv.mapAttempts, ...local.mapAttempts },
    mapMistakes: Array.from(new Set([...local.mapMistakes, ...srv.mapMistakes])),
    mapFound: Array.from(new Set([...local.mapFound, ...srv.mapFound])),
    mapCompleted: local.mapCompleted || srv.mapCompleted,
    writtenDone,
    weakItems,
    itemStats,
  };
}

export async function hydrateProgressFromServer(): Promise<StudentProgressState> {
  const local = loadProgress();
  const auth = getAuth();
  if (!auth?.token || auth.user.role !== "student") {
    return local;
  }
  try {
    const res = await fetch(`${API_BASE}/me/progress`, {
      headers: { Authorization: `Bearer ${auth.token}` },
    });
    if (!res.ok) return local;
    const data = (await res.json()) as {
      streak?: number;
      longestStreak?: number;
      lastStudyDate?: string;
      progress?: Record<string, Partial<ChapterProgress>>;
    };

    const serverChapters = data.progress || {};
    const allChapterIds = new Set([...Object.keys(local.chapters), ...Object.keys(serverChapters)]);
    const mergedChapters: Record<string, ChapterProgress> = {};
    for (const chId of allChapterIds) {
      mergedChapters[chId] = mergeChapterProgress(
        normalizeChapterProgress(local.chapters[chId]),
        serverChapters[chId]
      );
    }

    const srvStreak = typeof data.streak === "number" ? data.streak : 0;
    const mergedStreak = Math.max(local.streak, srvStreak);
    const mergedLongest = Math.max(
      typeof data.longestStreak === "number" ? data.longestStreak : 0,
      local.longestStreak,
      mergedStreak
    );
    const srvDate = data.lastStudyDate || "";
    const latestDate = local.lastStudyDate >= srvDate ? local.lastStudyDate : srvDate;

    const merged: StudentProgressState = {
      ...local,
      nickname: auth.user.displayName,
      streak: mergedStreak,
      longestStreak: mergedLongest,
      lastStudyDate: latestDate,
      chapters: mergedChapters,
    };
    saveProgress(merged);
    return merged;
  } catch {
    return local;
  }
}

export function saveProgress(nextState: StudentProgressState): StudentProgressState {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // Ignore storage quota / blocked storage errors.
    }
    void syncToBackend(nextState);
  }
  return nextState;
}

export function setNickname(nickname: string): StudentProgressState {
  const state = loadProgress();
  return saveProgress({ ...state, nickname: nickname.trim() });
}

export function getChapterProgress(state: StudentProgressState, chapterId: string): ChapterProgress {
  return normalizeChapterProgress(state.chapters[chapterId]);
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
        itemStats: updateItemStats(current.itemStats, eventId, known),
      },
    },
  });
}

export function recordMcqAnswer(
  chapterId: string,
  questionId: string,
  isCorrect: boolean,
  activity: string = "mcq"
): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  const mcqCorrect = isCorrect
    ? Array.from(new Set([...current.mcqCorrect, questionId]))
    : current.mcqCorrect;
  const weakItems = isCorrect
    ? current.weakItems.filter((id) => id !== questionId)
    : Array.from(new Set([...current.weakItems, questionId]));

  enqueueAttempt({
    subject: "social-science",
    chapterId,
    activity,
    questionId,
    isCorrect,
    score: isCorrect ? 1 : 0,
  });
  void flushAttemptQueue();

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
        itemStats: updateItemStats(current.itemStats, questionId, isCorrect),
      },
    },
  });
}

export interface LocalBadge {
  id: string;
  title: string;
  earned: boolean;
}

export function computeLocalBadges(state: StudentProgressState): LocalBadge[] {
  const chapters = Object.values(state.chapters);
  const notes = chapters.reduce((sum, ch) => sum + ch.notesRead.length, 0);
  const cards = chapters.reduce((sum, ch) => sum + ch.flashcardsDone.length, 0);
  const mcqs = chapters.reduce((sum, ch) => sum + ch.mcqCorrect.length, 0);
  const hasMap = chapters.some((ch) => ch.mapCompleted);
  const hasTimeline = chapters.some((ch) => ch.timelineCompleted);
  const bestStreak = Math.max(state.streak, state.longestStreak || 0);

  return [
    { id: "first-step", title: "First Step", earned: notes >= 1 },
    { id: "flashcard-finisher", title: "Flashcard Finisher", earned: cards >= 5 },
    { id: "quiz-starter", title: "Quiz Starter", earned: mcqs >= 5 },
    { id: "map-explorer", title: "Map Explorer", earned: hasMap },
    { id: "timeline-pro", title: "Timeline Pro", earned: hasTimeline },
    { id: "consistent-learner", title: "Consistent Learner", earned: bestStreak >= 3 },
    { id: "7-day-learner", title: "7-Day Learner", earned: bestStreak >= 7 },
  ];
}

export function markMatchesCompleted(chapterId: string): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  return saveProgress({
    ...base,
    chapters: {
      ...base.chapters,
      [chapterId]: { ...current, matchesCompleted: true },
    },
  });
}

export function markTimelineCompleted(chapterId: string): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  return saveProgress({
    ...base,
    chapters: {
      ...base.chapters,
      [chapterId]: { ...current, timelineCompleted: true },
    },
  });
}

export function recordMapAttempt(
  chapterId: string,
  placeId: string,
  isCorrect: boolean,
  totalPlaces: number
): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  const prevAttempts = current.mapAttempts[placeId] || 0;
  const nextAttempts = isCorrect ? prevAttempts : Math.min(3, prevAttempts + 1);

  const mapFound = isCorrect
    ? Array.from(new Set([...current.mapFound, placeId]))
    : current.mapFound;

  const failedThreeTimes = !isCorrect && nextAttempts >= 3;
  const mapMistakes = isCorrect
    ? current.mapMistakes.filter((id) => id !== placeId)
    : failedThreeTimes
    ? Array.from(new Set([...current.mapMistakes, placeId]))
    : current.mapMistakes;

  const weakItems = isCorrect
    ? current.weakItems.filter((id) => id !== placeId)
    : failedThreeTimes
    ? Array.from(new Set([...current.weakItems, placeId]))
    : current.weakItems;

  const resolvedCount = new Set([...mapFound, ...mapMistakes]).size;
  const mapCompleted = current.mapCompleted || resolvedCount >= totalPlaces;

  enqueueAttempt({
    subject: "social-science",
    chapterId,
    activity: "map",
    questionId: placeId,
    isCorrect,
    score: isCorrect ? 1 : 0,
  });
  void flushAttemptQueue();

  return saveProgress({
    ...base,
    chapters: {
      ...base.chapters,
      [chapterId]: {
        ...current,
        mapAttempts: { ...current.mapAttempts, [placeId]: nextAttempts },
        mapFound,
        mapMistakes,
        weakItems,
        mapCompleted,
        itemStats: updateItemStats(current.itemStats, placeId, isCorrect),
      },
    },
  });
}

export function markMapCompleted(chapterId: string): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  return saveProgress({
    ...base,
    chapters: {
      ...base.chapters,
      [chapterId]: { ...current, mapCompleted: true },
    },
  });
}

export function markWrittenDone(chapterId: string, questionId: string): StudentProgressState {
  const base = touchStreak(loadProgress());
  const current = getChapterProgress(base, chapterId);
  const writtenDone = Array.from(new Set([...current.writtenDone, questionId]));
  return saveProgress({
    ...base,
    chapters: {
      ...base.chapters,
      [chapterId]: { ...current, writtenDone },
    },
  });
}

export function getDueItemIds(progress: ChapterProgress): string[] {
  const today = todayIso();
  return Object.entries(progress.itemStats)
    .filter(([, stats]) => stats.dueDate && stats.dueDate <= today)
    .map(([id]) => id);
}

export function computeAccuracy(progress: ChapterProgress): number | null {
  if (progress.mcqAttempts === 0) {
    return null;
  }
  return Math.round((progress.mcqHits / progress.mcqAttempts) * 100);
}

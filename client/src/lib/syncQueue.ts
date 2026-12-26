"use client";

import { checkBackendHealth } from "@/lib/api";
import { API_BASE, getAuth } from "@/lib/auth";

export interface QueuedAttempt {
  subject: string;
  chapterId: string;
  activity: string;
  questionId: string;
  isCorrect: boolean;
  score: number;
}

const QUEUE_KEY = "tn10_offline_attempts_v1";

export function getQueuedAttempts(): QueuedAttempt[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedAttempt[]) : [];
  } catch {
    return [];
  }
}

export function enqueueAttempt(attempt: QueuedAttempt): void {
  if (typeof window === "undefined") return;
  try {
    const current = getQueuedAttempts();
    current.push(attempt);
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(current));
    window.dispatchEvent(new Event("tn10:queue-updated"));
  } catch {
    // Ignore storage errors.
  }
}

export async function flushAttemptQueue(): Promise<number> {
  if (typeof window === "undefined" || !navigator.onLine) return 0;
  const auth = getAuth();
  if (!auth?.token || auth.user.role !== "student") return 0;

  const queue = getQueuedAttempts();
  if (queue.length === 0) return 0;

  const healthy = await checkBackendHealth();
  if (!healthy) return 0;

  const remaining: QueuedAttempt[] = [];
  let sent = 0;

  for (const item of queue) {
    try {
      const res = await fetch(`${API_BASE}/me/attempts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${auth.token}`,
        },
        body: JSON.stringify(item),
      });
      if (res.ok) {
        sent += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }

  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
    window.dispatchEvent(new Event("tn10:queue-updated"));
  } catch {
    // Ignore storage errors.
  }
  return sent;
}

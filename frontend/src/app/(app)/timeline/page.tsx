"use client";

import * as React from "react";
import { CalendarClock } from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { TimelinePanel } from "@/components/lesson/TimelinePanel";
import { fetchLessonDetail, saveLessonProgress, type LessonDetail } from "@/lib/api";

export default function TimelineWorkspacePage() {
  const { setPointsDirect, awardPointsAnimation } = useAuth();
  const [lesson, setLesson] = React.useState<LessonDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const lessonRef = React.useRef<LessonDetail | null>(null);
  const queueRef = React.useRef<{ payload: Record<string, unknown>; animated: boolean; triggerEl?: HTMLElement | null }[]>([]);
  const flushingRef = React.useRef(false);

  const loadTimeline = React.useCallback(() => {
    setLoading(true);
    setError(null);
    fetchLessonDetail("history", 1)
      .then((res) => {
        lessonRef.current = res;
        setLesson(res);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load timeline.");
      })
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  async function flushTimelineQueue() {
    if (flushingRef.current || queueRef.current.length === 0) return;
    flushingRef.current = true;
    try {
      while (queueRef.current.length > 0) {
        const head = queueRef.current[0];
        const updated = await saveLessonProgress("history", 1, head.payload);
        queueRef.current.shift();
        if (!head.animated && updated.points_delta > 0) {
          awardPointsAnimation(updated.points_delta, head.triggerEl);
        }
        if (queueRef.current.length === 0) {
          setLesson((prev) => {
            if (!prev) return prev;
            const next = { ...prev, progress: updated };
            lessonRef.current = next;
            return next;
          });
          setPointsDirect(updated.user_points);
        }
      }
    } catch (err) {
      queueRef.current.shift();
      setSaveError(err instanceof Error ? err.message : "Could not save progress.");
    } finally {
      flushingRef.current = false;
      if (queueRef.current.length > 0) {
        void flushTimelineQueue();
      }
    }
  }

  function sendTimelineProgress(
    payload: Record<string, unknown>,
    triggerEl?: HTMLElement | null,
  ): { points_delta: number } {
    setSaveError(null);
    const cur = lessonRef.current;
    let delta = 0;
    if (cur) {
      const prog = cur.progress;
      const pointsAwarded = { ...(prog.points_awarded || {}) };
      const remember = {
        timeline_explored: [...(prog.remember_state?.timeline_explored || [])],
        timeline_match_done: Boolean(prog.remember_state?.timeline_match_done),
        timeline_order_done: Boolean(prog.remember_state?.timeline_order_done),
        timeline_attempts: { ...(prog.remember_state?.timeline_attempts || {}) },
      };

      if (typeof payload.timeline_explored_id === "string") {
        if (!remember.timeline_explored.includes(payload.timeline_explored_id)) {
          remember.timeline_explored.push(payload.timeline_explored_id);
        }
      }
      if (payload.timeline_match_done !== undefined) {
        const prior = Number(remember.timeline_attempts.match || 0);
        remember.timeline_attempts.match = prior + 1;
        const ok = Boolean(payload.timeline_match_correct);
        if (ok && !(Number(pointsAwarded["tl:match"] || 0) > 0)) {
          delta = prior === 0 ? 10 : 5;
          pointsAwarded["tl:match"] = delta;
        }
        if (ok) remember.timeline_match_done = true;
      }
      if (payload.timeline_order_done !== undefined) {
        const prior = Number(remember.timeline_attempts.order || 0);
        remember.timeline_attempts.order = prior + 1;
        const ok = Boolean(payload.timeline_order_correct);
        if (ok && !(Number(pointsAwarded["tl:order"] || 0) > 0)) {
          delta = prior === 0 ? 10 : 5;
          pointsAwarded["tl:order"] = delta;
        }
        if (ok) remember.timeline_order_done = true;
      }

      const nextProg = {
        ...prog,
        remember_state: remember,
        points_awarded: pointsAwarded,
        points_delta: delta,
        user_points: prog.user_points + delta,
      };
      const nextLesson = { ...cur, progress: nextProg };
      lessonRef.current = nextLesson;
      setLesson(nextLesson);
      if (delta > 0) {
        setPointsDirect(nextProg.user_points);
        awardPointsAnimation(delta, triggerEl);
      }
    }

    queueRef.current.push({ payload, animated: delta > 0, triggerEl });
    void flushTimelineQueue();
    return { points_delta: delta };
  }

  if (loading) {
    return <div className="h-72 animate-pulse rounded-2xl bg-[#EFF2F9]" />;
  }

  if (error || !lesson) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-6 text-sm font-semibold text-[#E5484D]">
        <span>{error || "Could not load timeline."}</span>
        <button
          type="button"
          onClick={loadTimeline}
          className="cursor-pointer rounded-xl border border-[#E2E7F3] bg-white px-4 py-2 text-xs font-bold text-[#1E2A4A]"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {saveError && (
        <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm font-semibold text-[#E5484D]">
          {saveError}
        </div>
      )}
      <section className="flex items-center gap-3 rounded-2xl border border-[#E2E7F3] bg-white p-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309]">
          <CalendarClock className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#1E2A4A]">Timeline Explorer &amp; Practice</h1>
          <p className="text-sm text-[#5B6785]">
            History Lesson 1: {lesson.title} ({lesson.timeline.length} key events)
          </p>
        </div>
      </section>

      <TimelinePanel
        timeline={lesson.timeline}
        rememberState={lesson.progress.remember_state}
        onExplore={(id) => {
          sendTimelineProgress({ timeline_explored_id: id });
        }}
        onMatchDone={(ok, el) =>
          sendTimelineProgress({ timeline_match_done: ok, timeline_match_correct: ok }, el)
        }
        onOrderDone={(ok, el) =>
          sendTimelineProgress({ timeline_order_done: ok, timeline_order_correct: ok }, el)
        }
      />
    </div>
  );
}

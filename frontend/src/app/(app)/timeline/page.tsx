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

  const loadTimeline = React.useCallback(() => {
    setLoading(true);
    setError(null);
    fetchLessonDetail("history", 1)
      .then((res) => setLesson(res))
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load timeline.");
      })
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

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
        onExplore={async (id) => {
          setSaveError(null);
          try {
            const updated = await saveLessonProgress("history", 1, { timeline_explored_id: id });
            setLesson((prev) => (prev ? { ...prev, progress: updated } : prev));
          } catch (err) {
            setSaveError(err instanceof Error ? err.message : "Could not save progress.");
          }
        }}
        onMatchDone={async (ok, el) => {
          setSaveError(null);
          try {
            const updated = await saveLessonProgress("history", 1, {
              timeline_match_done: ok,
              timeline_match_correct: ok,
            });
            setLesson((prev) => (prev ? { ...prev, progress: updated } : prev));
            setPointsDirect(updated.user_points);
            if (updated.points_delta > 0) awardPointsAnimation(updated.points_delta, el);
            return { points_delta: updated.points_delta };
          } catch (err) {
            setSaveError(err instanceof Error ? err.message : "Could not save progress.");
            return { points_delta: 0 };
          }
        }}
        onOrderDone={async (ok, el) => {
          setSaveError(null);
          try {
            const updated = await saveLessonProgress("history", 1, {
              timeline_order_done: ok,
              timeline_order_correct: ok,
            });
            setLesson((prev) => (prev ? { ...prev, progress: updated } : prev));
            setPointsDirect(updated.user_points);
            if (updated.points_delta > 0) awardPointsAnimation(updated.points_delta, el);
            return { points_delta: updated.points_delta };
          } catch (err) {
            setSaveError(err instanceof Error ? err.message : "Could not save progress.");
            return { points_delta: 0 };
          }
        }}
      />
    </div>
  );
}

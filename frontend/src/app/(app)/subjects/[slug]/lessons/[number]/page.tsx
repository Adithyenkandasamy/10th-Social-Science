"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  Compass,
  Layers,
  PenLine,
  RotateCcw,
  Sparkles,
  Star,
} from "lucide-react";
import { LearnTab } from "@/components/lesson/learn-tab";
import { MapTab } from "@/components/lesson/map-tab";
import { PracticeTab } from "@/components/lesson/practice-tab";
import { RememberTab } from "@/components/lesson/remember-tab";
import { WriteTab } from "@/components/lesson/write-tab";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProgressRing } from "@/components/ui/progress-ring";
import {
  fetchLessonDetail,
  recordTrackingActivity,
  saveLessonProgress,
  type LessonDetail,
  type LessonProgressState,
  type LessonProgressUpdatePayload,
  type PracticeItemUpdatePayload,
  type WrittenItemUpdatePayload,
} from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

type StudyTab = "learn" | "remember" | "practice" | "write" | "map";
type SaveStatus = "idle" | "saving" | "saved" | "error";

interface RevisionEntry {
  id: string;
  label: string;
  kindLabel: string;
  targetTab: "practice" | "write";
}

interface QueuedSave {
  payload: LessonProgressUpdatePayload;
  onAfterSave?: () => Promise<void>;
}

export default function LessonPage() {
  const params = useParams<{ slug: string; number: string }>();
  const subjectSlug = String(params?.slug || "history").toLowerCase();
  const lessonNumber = Number(params?.number || 1);
  const theme = getSubjectTheme(subjectSlug);

  const [lesson, setLesson] = React.useState<LessonDetail | null>(null);
  const [progress, setProgress] = React.useState<LessonProgressState>({
    learn_pct: 0,
    remember_pct: 0,
    practice_pct: 0,
    write_pct: 0,
    total_pct: 0,
  });
  const [tab, setTab] = React.useState<StudyTab>("learn");
  const [focusQuestionId, setFocusQuestionId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [saveStatus, setSaveStatus] = React.useState<SaveStatus>("idle");
  const [pendingSaveCount, setPendingSaveCount] = React.useState(0);

  const recordedSectionsRef = React.useRef<Set<string>>(new Set());
  const lastActiveAtRef = React.useRef<number>(Date.now());
  const failedSavesQueueRef = React.useRef<QueuedSave[]>([]);
  const isFlushingQueueRef = React.useRef(false);

  React.useEffect(() => {
    const markActive = () => {
      if (document.visibilityState === "visible") {
        lastActiveAtRef.current = Date.now();
      }
    };
    const events = ["pointerdown", "keydown", "mousemove", "scroll", "touchstart"] as const;
    events.forEach((evt) => window.addEventListener(evt, markActive, { passive: true }));
    document.addEventListener("visibilitychange", markActive);
    return () => {
      events.forEach((evt) => window.removeEventListener(evt, markActive));
      document.removeEventListener("visibilitychange", markActive);
    };
  }, []);

  // Support optional ?tab=...&focus=... query parameters from Overview revision links
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const qTab = sp.get("tab");
    const qFocus = sp.get("focus");
    if (qTab === "learn" || qTab === "remember" || qTab === "practice" || qTab === "write" || qTab === "map") {
      setTab(qTab);
    }
    if (qFocus) {
      setFocusQuestionId(qFocus);
    }
  }, [subjectSlug, lessonNumber]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setSaveStatus("idle");
    setPendingSaveCount(0);
    failedSavesQueueRef.current = [];
    isFlushingQueueRef.current = false;
    fetchLessonDetail(subjectSlug, lessonNumber)
      .then((data) => {
        if (!active) return;
        setLesson(data);
        if (data.progress) setProgress(data.progress);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load this lesson.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [subjectSlug, lessonNumber]);

  // Track active study minutes only while the tab is visible and student is not idle (< 2 min)
  React.useEffect(() => {
    if (!lesson) return;
    const IDLE_MS = 120_000;
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastActiveAtRef.current < IDLE_MS
      ) {
        void recordTrackingActivity({
          subject: subjectSlug,
          lesson_number: lessonNumber,
          kind: "minutes",
          amount: 1,
        }).catch(() => {});
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [lesson, subjectSlug, lessonNumber]);

  async function flushSaveQueue() {
    if (isFlushingQueueRef.current) return;
    if (failedSavesQueueRef.current.length === 0) {
      setPendingSaveCount(0);
      return;
    }

    isFlushingQueueRef.current = true;
    setSaveStatus("saving");

    while (failedSavesQueueRef.current.length > 0) {
      const head = failedSavesQueueRef.current[0];
      try {
        const updated = await saveLessonProgress(subjectSlug, lessonNumber, head.payload);
        setProgress((prev) => ({
          ...updated,
          answered_keys_today: updated.answered_keys_today ?? prev.answered_keys_today,
        }));
        if (head.onAfterSave) {
          await head.onAfterSave();
        }
        failedSavesQueueRef.current.shift();
        setPendingSaveCount(failedSavesQueueRef.current.length);
      } catch {
        setPendingSaveCount(failedSavesQueueRef.current.length);
        setSaveStatus("error");
        isFlushingQueueRef.current = false;
        return;
      }
    }

    setPendingSaveCount(0);
    setSaveStatus("saved");
    isFlushingQueueRef.current = false;
  }

  async function persistProgress(
    payload: LessonProgressUpdatePayload,
    onAfterSave?: () => Promise<void>,
  ) {
    failedSavesQueueRef.current.push({ payload, onAfterSave });
    setPendingSaveCount(failedSavesQueueRef.current.length);
    await flushSaveQueue();
  }

  async function handleRetrySave() {
    await flushSaveQueue();
  }

  async function handleSectionComplete(sectionId: string, sectionIndex: number) {
    await persistProgress(
      {
        completed_section_id: sectionId,
        completed_section_index: sectionIndex,
      },
      async () => {
        if (!recordedSectionsRef.current.has(sectionId)) {
          recordedSectionsRef.current.add(sectionId);
          await recordTrackingActivity({
            subject: subjectSlug,
            lesson_number: lessonNumber,
            kind: "section",
            amount: 1,
            item_key: sectionId,
          });
        }
      },
    );
  }

  async function handleFlashcardComplete(wordId: string) {
    await persistProgress({
      completed_flashcard_id: wordId,
    });
  }

  async function handleTimelineExplore(itemId: string) {
    await persistProgress({
      timeline_explored_id: itemId,
    });
  }

  async function handleTimelineOrderDone() {
    await persistProgress({
      timeline_order_done: true,
    });
  }

  async function handlePracticeAnswerById(payload: {
    question_id: string;
    kind: "mcq" | "fill" | "stmt" | "match";
    answer: string;
    is_correct: boolean;
    need_again?: boolean;
    activity_key?: string;
  }) {
    await persistProgress(
      {
        practice_answer: {
          question_id: payload.question_id,
          kind: payload.kind,
          answer: payload.answer,
          is_correct: payload.is_correct,
          need_again: payload.need_again,
        },
      },
      async () => {
        const key = payload.activity_key || payload.question_id;
        await recordTrackingActivity({
          subject: subjectSlug,
          lesson_number: lessonNumber,
          kind: "question",
          amount: 1,
          correct_count: payload.is_correct ? 1 : 0,
          item_keys: [key],
          item_correct: [payload.is_correct],
        });
      },
    );
  }

  async function handleToggleNeedAgain(itemId: string, needAgain: boolean) {
    await persistProgress({
      need_again_update: {
        item_id: itemId,
        need_again: needAgain,
      },
    });
  }

  async function handleLegacyPracticeUpdate(payload: {
    practice_items?: PracticeItemUpdatePayload[];
    match_checked?: boolean;
    activity_keys: string[];
    activity_correct: boolean[];
  }) {
    await persistProgress(
      {
        practice_items: payload.practice_items,
        match_checked: payload.match_checked,
      },
      async () => {
        if (payload.activity_keys.length > 0) {
          await recordTrackingActivity({
            subject: subjectSlug,
            lesson_number: lessonNumber,
            kind: "question",
            amount: payload.activity_keys.length,
            correct_count: payload.activity_correct.filter(Boolean).length,
            item_keys: payload.activity_keys,
            item_correct: payload.activity_correct,
          });
        }
      },
    );
  }

  async function handleWriteProgress(payload: {
    question_id: string;
    revealed_point_id?: string;
    arranged?: boolean;
    trick_shown?: boolean;
    status?: "got_it" | "need_again";
  }) {
    await persistProgress({
      written_progress: payload,
    });
  }

  async function handleLegacyWriteSave(writtenItem: WrittenItemUpdatePayload) {
    await persistProgress({
      written_item: writtenItem,
    });
  }

  async function handleMapCheck(targetId: string, tappedId: string) {
    await persistProgress({
      map_check: {
        location_id: targetId,
        tapped_id: tappedId,
      },
    });
  }

  const revisionEntries = React.useMemo<RevisionEntry[]>(() => {
    if (!lesson) return [];
    const ids = new Set<string>(progress.revision_items ?? []);
    for (const id of progress.practice_state?.need_again ?? []) {
      ids.add(id);
    }
    if (progress.written_state) {
      for (const [id, st] of Object.entries(progress.written_state)) {
        if (st?.status === "need_again") {
          ids.add(id);
        }
      }
    }
    if (ids.size === 0) return [];

    const lookup = new Map<string, RevisionEntry>();
    lesson.mcq.forEach((item, idx) => {
      const id = item.id || `mcq-${idx}`;
      lookup.set(id, { id, label: item.q, kindLabel: "Practice · MCQ", targetTab: "practice" });
    });
    lesson.fill.forEach((item, idx) => {
      const id = item.id || `fill-${idx}`;
      lookup.set(id, { id, label: item.q, kindLabel: "Practice · Fill", targetTab: "practice" });
    });
    lesson.statements.forEach((item, idx) => {
      const id = item.id || `stmt-${idx}`;
      lookup.set(id, { id, label: item.q, kindLabel: "Practice · Statements", targetTab: "practice" });
    });
    lesson.match.forEach((item, idx) => {
      const id = item.id || `match-${idx}`;
      lookup.set(id, {
        id,
        label: `${item.left} → ${item.right}`,
        kindLabel: "Practice · Match",
        targetTab: "practice",
      });
    });
    lesson.written.forEach((item, idx) => {
      const id = item.id || `written-${idx}`;
      lookup.set(id, {
        id,
        label: item.q,
        kindLabel: `${item.marks} marks`,
        targetTab: "write",
      });
    });

    return Array.from(ids).map(
      (id) =>
        lookup.get(id) ?? {
          id,
          label: id,
          kindLabel: "Revision",
          targetTab: "practice",
        },
    );
  }, [lesson, progress.revision_items, progress.practice_state, progress.written_state]);

  // Keep reference so linter doesn't complain if legacy handler is used cleanly
  void handleLegacyWriteSave;

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-2xl bg-muted/70" />
        <div className="h-72 animate-pulse rounded-2xl bg-muted/70" />
      </div>
    );
  }

  if (error || !lesson) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link href={`/subjects/${subjectSlug}`}>
            <ArrowLeft className="h-4 w-4" />
            Back to {theme.name}
          </Link>
        </Button>
        <Card>
          <CardContent className="space-y-2 p-6">
            <h1 className="text-xl font-bold">Lesson unavailable</h1>
            <p className="text-sm text-muted-foreground">
              {error || "This lesson could not be loaded."}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const hasMap = Boolean(lesson.map && lesson.map.locations.length > 0);
  const mapPct = hasMap
    ? Math.round(
        ((progress.map_state?.correct_ids?.length ?? 0) /
          Math.max(lesson.map?.locations.length ?? 1, 1)) *
          100,
      )
    : 0;

  const tabs: {
    id: StudyTab;
    label: string;
    pct: number;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "learn", label: "Learn", pct: progress.learn_pct, icon: BookOpen },
    { id: "remember", label: "Remember", pct: progress.remember_pct, icon: Layers },
    { id: "practice", label: "Practice", pct: progress.practice_pct, icon: Sparkles },
    { id: "write", label: "Write", pct: progress.write_pct, icon: PenLine },
    ...(hasMap ? [{ id: "map" as const, label: "Map", pct: mapPct, icon: Compass }] : []),
  ];

  const starsEarned = progress.stars ?? 0;
  const starMilestones = [
    { key: "learn", label: "Learn", done: Boolean(progress.star_details?.learn) },
    { key: "questions", label: "Questions", done: Boolean(progress.star_details?.questions) },
    {
      key: "timeline_map",
      label: hasMap ? "Timeline & Map" : "Timeline",
      done: Boolean(progress.star_details?.timeline_map),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link href={`/subjects/${subjectSlug}`}>
            <ArrowLeft className="h-4 w-4" />
            Back to {theme.name}
          </Link>
        </Button>

        {saveStatus === "saving" && (
          <Badge variant="default" className="text-xs">
            Saving…
          </Badge>
        )}
        {saveStatus === "saved" && pendingSaveCount === 0 && (
          <Badge className="gap-1 bg-emerald-500/15 text-xs text-emerald-700 dark:text-emerald-300">
            <Check className="h-3.5 w-3.5" />
            Saved
          </Badge>
        )}
        {(saveStatus === "error" || pendingSaveCount > 0) && saveStatus !== "saving" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRetrySave}
            className="h-8 gap-1.5 rounded-full border-rose-500/40 bg-rose-500/10 px-3 text-xs text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {pendingSaveCount > 1
              ? `Not saved (${pendingSaveCount}), retry`
              : "Not saved, retry"}
          </Button>
        )}
      </div>

      <Card className={cn("border", theme.borderClass, theme.softBgClass)}>
        <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={theme.badgeClass}>
                {theme.name} · Lesson {lesson.number}
              </Badge>
              {lesson.page_range && (
                <span className="text-xs text-muted-foreground">
                  Book pages {lesson.page_range.book_start}–{lesson.page_range.book_end}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{lesson.title}</h1>

            {/* Three stars progress strip */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <div
                className="flex items-center gap-1"
                aria-label={`${starsEarned} of 3 stars earned`}
              >
                {[0, 1, 2].map((idx) => (
                  <Star
                    key={idx}
                    className={cn(
                      "h-4 w-4",
                      idx < starsEarned
                        ? "fill-amber-400 text-amber-500"
                        : "text-muted-foreground/40",
                    )}
                  />
                ))}
              </div>
              <span className="text-xs font-semibold text-foreground tabular-nums">
                {starsEarned}/3 stars
              </span>
              <span className="text-xs text-muted-foreground">·</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {starMilestones.map((m) => (
                  <span
                    key={m.key}
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-medium",
                      m.done
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-background/60 text-muted-foreground",
                    )}
                  >
                    {m.done ? "★ " : ""}
                    {m.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 self-end sm:self-center">
            <ProgressRing
              value={progress.total_pct}
              size={64}
              strokeWidth={5}
              strokeClassName={theme.ringStroke}
            />
          </div>
        </CardContent>
      </Card>

      {/* Need again revision list for this lesson */}
      {revisionEntries.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="space-y-2.5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 dark:text-amber-300">
                <Bookmark className="h-4 w-4" />
                Revision list · {revisionEntries.length} item
                {revisionEntries.length === 1 ? "" : "s"} marked &quot;Need again&quot;
              </span>
            </div>
            <div className="space-y-2">
              {revisionEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-0.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {entry.kindLabel}
                    </span>
                    <p className="truncate text-sm font-medium text-foreground">{entry.label}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setTab(entry.targetTab);
                        setFocusQuestionId(entry.id);
                      }}
                    >
                      Review
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (entry.targetTab === "write") {
                          void handleWriteProgress({ question_id: entry.id, status: "got_it" });
                        } else {
                          void handleToggleNeedAgain(entry.id, false);
                        }
                      }}
                    >
                      Got it
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Study Mode Tabs */}
      <div
        className={cn(
          "grid grid-cols-2 gap-2.5",
          hasMap ? "sm:grid-cols-5" : "sm:grid-cols-4",
        )}
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-card text-foreground hover:bg-muted/60",
              )}
            >
              <span className="flex items-center gap-2 text-[15px] font-semibold">
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </span>
              <span
                className={cn(
                  "text-xs font-semibold tabular-nums",
                  active ? "text-primary-foreground/85" : "text-muted-foreground",
                )}
              >
                {item.pct}%
              </span>
            </button>
          );
        })}
      </div>

      {/* Keep tabs mounted so state and positions persist across tab switches */}
      <div className={tab === "learn" ? "block" : "hidden"}>
        <LearnTab
          subject={subjectSlug}
          lessonNumber={lessonNumber}
          sections={lesson.sections}
          words={lesson.words}
          theme={theme}
          initialCompletedSections={progress.completed_sections ?? []}
          onSectionComplete={handleSectionComplete}
        />
      </div>

      <div className={tab === "remember" ? "block" : "hidden"}>
        <RememberTab
          subject={subjectSlug}
          lessonNumber={lessonNumber}
          people={lesson.people}
          words={lesson.words}
          timeline={lesson.timeline}
          theme={theme}
          initialCompletedFlashcards={progress.completed_flashcards ?? []}
          initialRememberState={progress.remember_state}
          onFlashcardComplete={handleFlashcardComplete}
          onTimelineExplore={handleTimelineExplore}
          onTimelineOrderDone={handleTimelineOrderDone}
        />
      </div>

      <div className={tab === "practice" ? "block" : "hidden"}>
        <PracticeTab
          mcq={lesson.mcq}
          fill={lesson.fill}
          statements={lesson.statements}
          match={lesson.match}
          initialPracticeState={progress.practice_state}
          initialAnsweredKeysToday={progress.answered_keys_today ?? []}
          focusQuestionId={focusQuestionId}
          onPracticeAnswerById={handlePracticeAnswerById}
          onToggleNeedAgain={handleToggleNeedAgain}
          onLegacyPracticeUpdate={handleLegacyPracticeUpdate}
        />
      </div>

      <div className={tab === "write" ? "block" : "hidden"}>
        <WriteTab
          written={lesson.written}
          initialWrittenState={progress.written_state}
          focusQuestionId={focusQuestionId}
          onWriteProgress={handleWriteProgress}
        />
      </div>

      {hasMap && lesson.map && (
        <div className={tab === "map" ? "block" : "hidden"}>
          <MapTab
            mapData={lesson.map}
            initialMapState={progress.map_state}
            theme={theme}
            onMapCheck={handleMapCheck}
          />
        </div>
      )}
    </div>
  );
}

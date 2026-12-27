"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, BookOpen, Layers, PenLine, ShieldAlert, Sparkles } from "lucide-react";
import { LearnTab } from "@/components/lesson/learn-tab";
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
} from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

type StudyTab = "learn" | "remember" | "practice" | "write";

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
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const recordedSectionsRef = React.useRef<Set<number>>(new Set());

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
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

  // Track active study minutes only while the tab is visible
  React.useEffect(() => {
    if (!lesson) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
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

  async function handleSectionComplete(sectionIndex: number) {
    try {
      const updated = await saveLessonProgress(subjectSlug, lessonNumber, {
        completed_section_index: sectionIndex,
      });
      setProgress(updated);
      if (!recordedSectionsRef.current.has(sectionIndex)) {
        recordedSectionsRef.current.add(sectionIndex);
        await recordTrackingActivity({
          subject: subjectSlug,
          lesson_number: lessonNumber,
          kind: "section",
          amount: 1,
          item_key: `sec-${sectionIndex}`,
        });
      }
    } catch {
      // Keep UI responsive even if a background sync fails
    }
  }

  async function handleRememberProgress(pct: number) {
    try {
      const updated = await saveLessonProgress(subjectSlug, lessonNumber, { remember_pct: pct });
      setProgress(updated);
    } catch {}
  }

  async function handlePracticeScore(
    itemKeys: string[],
    itemCorrect: boolean[],
    practicePct: number,
  ) {
    try {
      const updated = await saveLessonProgress(subjectSlug, lessonNumber, {
        practice_pct: practicePct,
      });
      setProgress(updated);
      if (itemKeys.length > 0) {
        await recordTrackingActivity({
          subject: subjectSlug,
          lesson_number: lessonNumber,
          kind: "question",
          amount: itemKeys.length,
          correct_count: itemCorrect.filter(Boolean).length,
          item_keys: itemKeys,
          item_correct: itemCorrect,
        });
      }
    } catch {}
  }

  async function handleWriteProgress(pct: number) {
    try {
      const updated = await saveLessonProgress(subjectSlug, lessonNumber, { write_pct: pct });
      setProgress(updated);
    } catch {}
  }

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
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link href={`/subjects/${subjectSlug}`}>
            <ArrowLeft className="h-4 w-4" />
            Back to {theme.name}
          </Link>
        </Button>

        {lesson.is_admin_preview && (
          <Badge className="gap-1.5 border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            Unverified · Admin preview
          </Badge>
        )}
      </div>

      <Card className={cn("border", theme.borderClass, theme.softBgClass)}>
        <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={theme.badgeClass}>
                {theme.name} · Lesson {lesson.number}
              </Badge>
              {lesson.page_range && (
                <span className="text-xs text-muted-foreground">
                  Book pages {lesson.page_range.book_start}–{lesson.page_range.book_end} (PDF{" "}
                  {lesson.page_range.pdf_start}–{lesson.page_range.pdf_end})
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{lesson.title}</h1>
          </div>
          <div className="flex items-center gap-3">
            <ProgressRing
              value={progress.total_pct}
              size={64}
              strokeWidth={5}
              strokeClassName={theme.ringStroke}
            />
          </div>
        </CardContent>
      </Card>

      {/* 4 Study Mode Tabs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left transition-colors cursor-pointer",
                active
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-card text-foreground hover:bg-muted/60",
              )}
            >
              <span className="flex items-center gap-2 text-[15px] font-semibold">
                <Icon className="h-4 w-4" />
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

      {tab === "learn" && (
        <LearnTab
          subject={subjectSlug}
          lessonNumber={lessonNumber}
          sections={lesson.sections}
          words={lesson.words}
          theme={theme}
          initialCompletedSections={progress.completed_sections ?? []}
          onSectionComplete={handleSectionComplete}
        />
      )}

      {tab === "remember" && (
        <RememberTab
          subject={subjectSlug}
          lessonNumber={lessonNumber}
          people={lesson.people}
          words={lesson.words}
          timeline={lesson.timeline}
          theme={theme}
          onRememberProgress={handleRememberProgress}
        />
      )}

      {tab === "practice" && (
        <PracticeTab
          mcq={lesson.mcq}
          fill={lesson.fill}
          statements={lesson.statements}
          match={lesson.match}
          initialAnsweredKeysToday={progress.answered_keys_today ?? []}
          onPracticeScore={handlePracticeScore}
        />
      )}

      {tab === "write" && (
        <WriteTab written={lesson.written} onWriteProgress={handleWriteProgress} />
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  lessonImageUrl,
  type LessonSection,
  type LessonWord,
} from "@/lib/api";
import type { SubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

interface LearnTabProps {
  subject: string;
  lessonNumber: number;
  sections: LessonSection[];
  words: LessonWord[];
  theme: SubjectTheme;
  initialLearnPct: number;
  onSectionComplete: (sectionIndex: number, totalSections: number) => Promise<void>;
}

export function LearnTab({
  subject,
  lessonNumber,
  sections,
  words,
  theme,
  initialLearnPct,
  onSectionComplete,
}: LearnTabProps) {
  const initialCount = Math.round((initialLearnPct / 100) * sections.length);
  const [index, setIndex] = React.useState(0);
  const [completedIndices, setCompletedIndices] = React.useState<Set<number>>(() => {
    const s = new Set<number>();
    for (let i = 0; i < initialCount; i++) s.add(i);
    return s;
  });
  const [showAllWords, setShowAllWords] = React.useState(false);

  const current = sections[index];
  if (!current) return null;

  const sectionTextLower = `${current.title} ${current.bullets.join(" ")}`.toLowerCase();
  const matchingWords = words.filter(
    (w) =>
      sectionTextLower.includes(w.word.toLowerCase()) ||
      w.page === current.page,
  );

  async function handleCompleteAndNext() {
    const nextCompleted = new Set(completedIndices);
    nextCompleted.add(index);
    setCompletedIndices(nextCompleted);
    await onSectionComplete(index, sections.length);
    if (index < sections.length - 1) {
      setIndex(index + 1);
    }
  }

  const pct = Math.round((completedIndices.size / sections.length) * 100);

  return (
    <div className="space-y-6">
      {/* Calm section progress strip */}
      <Card>
        <CardContent className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold">
              Section {index + 1} of {sections.length}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {completedIndices.size} / {sections.length} completed ({pct}%)
            </span>
          </div>
          <ProgressBar value={pct} barClassName={theme.barClass} label="Learn progress" />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {sections.map((sec, i) => {
              const isDone = completedIndices.has(i);
              const isCurrent = i === index;
              return (
                <button
                  key={sec.title}
                  type="button"
                  onClick={() => setIndex(i)}
                  title={sec.title}
                  className={cn(
                    "h-7 min-w-7 rounded-lg border px-2 text-xs font-semibold transition-colors cursor-pointer",
                    isCurrent
                      ? "border-primary bg-primary text-primary-foreground"
                      : isDone
                        ? theme.badgeClass
                        : "border-border bg-background text-muted-foreground hover:bg-muted/60",
                  )}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Main reading card — static and calm (no animation behind text) */}
      <Card>
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge className={theme.badgeClass}>PDF p.{current.page}</Badge>
            {completedIndices.has(index) && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Completed
              </span>
            )}
          </div>
          <CardTitle className="text-xl sm:text-2xl">{current.title}</CardTitle>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className={cn("grid gap-6", current.image ? "lg:grid-cols-[minmax(0,1fr)_280px]" : "")}>
            <ul className="space-y-3 text-[17px] leading-relaxed text-foreground">
              {current.bullets.map((bullet, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={cn("mt-2.5 h-2 w-2 shrink-0 rounded-full", theme.dotClass)}
                  />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>

            {current.image && (
              <figure className="space-y-2 rounded-xl border border-border bg-background/70 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lessonImageUrl(subject, lessonNumber, current.image)}
                  alt={current.title}
                  className="max-h-64 w-full rounded-lg object-contain"
                />
                <figcaption className="text-center text-xs text-muted-foreground">
                  Textbook illustration (p.{current.page})
                </figcaption>
              </figure>
            )}
          </div>

          {current.note && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-50/80 p-4 text-sm leading-relaxed text-amber-950 dark:bg-amber-950/30 dark:text-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <p>{current.note}</p>
            </div>
          )}

          {/* Key words for this section */}
          {(matchingWords.length > 0 || words.length > 0) && (
            <div className="space-y-3 border-t border-border pt-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <BookOpen className="h-4 w-4 text-muted-foreground" />
                  <span>Key Words</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAllWords((v) => !v)}
                >
                  {showAllWords ? "Show section words" : `Show all ${words.length} words`}
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {(showAllWords ? words : matchingWords.length > 0 ? matchingWords : words.slice(0, 4)).map((w) => (
                  <div
                    key={w.word}
                    className="rounded-xl border border-border bg-background/70 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{w.word}</span>
                      <span className="text-xs text-muted-foreground">p.{w.page}</span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{w.meaning}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Navigation actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <Button
              variant="outline"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={index === 0}
            >
              <ArrowLeft className="h-4 w-4" />
              Previous
            </Button>

            <Button onClick={handleCompleteAndNext}>
              {index === sections.length - 1 ? "Mark section finished" : "Done & Next section"}
              {index < sections.length - 1 && <ArrowRight className="h-4 w-4" />}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ChapterContent } from "@/lib/content";
import {
  computeAccuracy,
  emptyChapterProgress,
  getChapterProgress,
  getDueItemIds,
  loadProgress,
  type ChapterProgress,
} from "@/lib/progress";
import { getRecommendedNextStep } from "@/lib/recommender";
import { PageHeader } from "@/components/PageHeader";
import { ProgressBar } from "@/components/ProgressBar";

interface ChapterHubClientProps {
  chapter: ChapterContent;
}

export function ChapterHubClient({ chapter }: ChapterHubClientProps) {
  const [chapterProg, setChapterProg] = useState<ChapterProgress>(emptyChapterProgress());

  useEffect(() => {
    const state = loadProgress();
    setChapterProg(getChapterProgress(state, chapter.id));
  }, [chapter.id]);

  const objectiveCount = chapter.questions.filter((q) => q.type !== "written").length;
  const writtenCount = chapter.questions.filter((q) => q.type === "written").length;
  const totalItems =
    chapter.notes.length +
    chapter.events.length +
    objectiveCount +
    writtenCount +
    (chapter.matches.length > 0 ? 1 : 0) +
    2;
  const doneItems =
    chapterProg.notesRead.length +
    chapterProg.flashcardsDone.length +
    chapterProg.mcqCorrect.length +
    chapterProg.writtenDone.length +
    (chapterProg.matchesCompleted ? 1 : 0) +
    (chapterProg.timelineCompleted ? 1 : 0) +
    (chapterProg.mapCompleted ? 1 : 0);
  const accuracy = computeAccuracy(chapterProg);
  const dueCount = getDueItemIds(chapterProg).length;
  const recommendation = getRecommendedNextStep(chapter, chapterProg);

  const activities = [
    {
      key: "understand",
      title: "1. Learn",
      description: `Read ${chapter.notes.length} short notes and tap ${chapter.words.length} highlighted words for meanings.`,
      href: `/chapter/${chapter.id}/learn`,
      status: `${chapterProg.notesRead.length}/${chapter.notes.length} notes read`,
      completed: chapterProg.notesRead.length >= chapter.notes.length,
    },
    {
      key: "remember",
      title: "2. Remember",
      description: `Review ${chapter.events.length} date flashcards with simple memory tricks.`,
      href: `/chapter/${chapter.id}/remember`,
      status: `${chapterProg.flashcardsDone.length}/${chapter.events.length} mastered`,
      completed: chapterProg.flashcardsDone.length >= chapter.events.length,
    },
    {
      key: "practise",
      title: "3. Play",
      description: `Solve ${objectiveCount} MCQs, True/False, Fill in the blanks, Match, Timeline, and Map.`,
      href: `/chapter/${chapter.id}/play`,
      status:
        accuracy !== null
          ? `${accuracy}% accuracy${chapterProg.mapCompleted ? " · Map done" : ""}`
          : "Interactive games",
      completed:
        chapterProg.mcqCorrect.length >= objectiveCount &&
        chapterProg.matchesCompleted &&
        chapterProg.timelineCompleted &&
        chapterProg.mapCompleted,
    },
    {
      key: "write",
      title: "4. Write",
      description: `Practise ${writtenCount} two-mark & five-mark answers with model answers and key-point self-check.`,
      href: `/chapter/${chapter.id}/write`,
      status: `${chapterProg.writtenDone.length}/${writtenCount} practiced`,
      completed: chapterProg.writtenDone.length >= writtenCount,
    },
    {
      key: "daily",
      title: "5-Min Daily Practice",
      description: "Quick 5-question mix focused on weak topics and missed answers.",
      href: `/chapter/${chapter.id}/daily`,
      status: dueCount > 0 ? `${dueCount} due` : "5-min boost",
      completed: recommendation.completed,
    },
    {
      key: "revise",
      title: "Revise Mistakes",
      description: "Retry missed questions, due flashcards, and strengthen weak topics.",
      href: `/chapter/${chapter.id}/revise`,
      status: dueCount > 0 ? `${dueCount} due` : "All clear",
      completed: dueCount === 0 && chapterProg.weakItems.length === 0,
    },
  ];

  return (
    <main className="space-y-6">
      <PageHeader
        backHref={`/subject/${chapter.subject}`}
        backLabel="History"
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Social Science", href: "/social-science" },
          { label: "Unit 1" },
        ]}
        title={chapter.title}
        subtitle="Guided path: Learn > Remember > Play > Write"
      />

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#bfdbfe] bg-[#eff6ff]/60 p-5">
        <div className="min-w-[220px] flex-1">
          <ProgressBar value={doneItems} max={totalItems} label="Overall chapter progress" />
        </div>
        <Link
          href={recommendation.href}
          className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#1d4ed8] px-5 text-base font-bold text-white hover:bg-[#1e40af]"
        >
          {recommendation.ctaLabel} →
        </Link>
      </section>

      <section aria-label="Chapter activities" className="space-y-3">
        {activities.map((act) => {
          const isRecommended = recommendation.stepKey === act.key;
          return (
            <Link
              key={act.title}
              href={act.href}
              className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 transition-colors ${
                isRecommended
                  ? "border-[#1d4ed8] bg-[#eff6ff]/40"
                  : "border-[#e5e7eb] bg-white hover:border-[#1d4ed8]"
              }`}
            >
              <div className="max-w-lg">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-[#111827]">{act.title}</h2>
                  {isRecommended ? (
                    <span className="rounded-md bg-[#1d4ed8] px-2.5 py-0.5 text-xs font-semibold text-white">
                      Current · Recommended next
                    </span>
                  ) : act.completed ? (
                    <span className="rounded-md bg-[#f0fdf4] px-2.5 py-0.5 text-xs font-semibold text-[#15803d]">
                      Completed ✓
                    </span>
                  ) : (
                    <span className="rounded-md bg-[#f3f4f6] px-2.5 py-0.5 text-xs font-medium text-[#4b5563]">
                      Upcoming
                    </span>
                  )}
                </div>
                <p className="mt-1 text-base text-[#4b5563]">{act.description}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium tabular-nums text-[#4b5563]">
                  {act.status}
                </span>
                <span className="inline-flex min-h-[48px] items-center rounded-lg bg-[#1d4ed8] px-4 text-base font-semibold text-white">
                  Open
                </span>
              </div>
            </Link>
          );
        })}
      </section>

      {recommendation.completed && (
        <section className="rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] p-5">
          <h2 className="text-lg font-bold text-[#15803d]">
            Chapter complete! Choose what you want to do next:
          </h2>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <Link
              href={`/chapter/${chapter.id}/revise`}
              className="inline-flex min-h-[44px] items-center rounded-lg bg-[#15803d] px-4 text-sm font-semibold text-white"
            >
              Revise My Mistakes
            </Link>
            <Link
              href={`/chapter/${chapter.id}/revise`}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#86efac] bg-white px-4 text-sm font-semibold text-[#15803d]"
            >
              Quick Revision
            </Link>
            <Link
              href={`/chapter/${chapter.id}/play`}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#86efac] bg-white px-4 text-sm font-semibold text-[#15803d]"
            >
              Practise More
            </Link>
            <Link
              href={`/chapter/${chapter.id}/write`}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#86efac] bg-white px-4 text-sm font-semibold text-[#15803d]"
            >
              Try a Challenge
            </Link>
          </div>
        </section>
      )}
    </main>
  );
}

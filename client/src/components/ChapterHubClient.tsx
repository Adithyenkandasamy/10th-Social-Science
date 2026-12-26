"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ChapterContent } from "@/lib/content";
import {
  computeAccuracy,
  getChapterProgress,
  getDueItemIds,
  loadProgress,
  type ChapterProgress,
} from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";
import { ProgressBar } from "@/components/ProgressBar";

interface ChapterHubClientProps {
  chapter: ChapterContent;
}

export function ChapterHubClient({ chapter }: ChapterHubClientProps) {
  const [chapterProg, setChapterProg] = useState<ChapterProgress | null>(null);

  useEffect(() => {
    const state = loadProgress();
    setChapterProg(getChapterProgress(state, chapter.id));
  }, [chapter.id]);

  const mcqCount = chapter.questions.filter((q) => q.type === "mcq").length;
  const writtenCount = chapter.questions.filter((q) => q.type === "written").length;
  const totalItems =
    chapter.notes.length +
    chapter.events.length +
    mcqCount +
    writtenCount +
    (chapter.matches.length > 0 ? 1 : 0) +
    1 + // timeline
    1; // map
  const doneItems = chapterProg
    ? chapterProg.notesRead.length +
      chapterProg.flashcardsDone.length +
      chapterProg.mcqCorrect.length +
      chapterProg.writtenDone.length +
      (chapterProg.matchesCompleted ? 1 : 0) +
      (chapterProg.timelineCompleted ? 1 : 0) +
      (chapterProg.mapCompleted ? 1 : 0)
    : 0;
  const accuracy = chapterProg ? computeAccuracy(chapterProg) : null;
  const dueCount = chapterProg ? getDueItemIds(chapterProg).length : 0;

  const activities = [
    {
      title: "Learn",
      description: `Read ${chapter.notes.length} short notes and tap ${chapter.words.length} highlighted words for meanings.`,
      href: `/chapter/${chapter.id}/learn`,
      status: chapterProg
        ? `${chapterProg.notesRead.length}/${chapter.notes.length} notes read`
        : `${chapter.notes.length} notes`,
    },
    {
      title: "Remember",
      description: `Practice ${chapter.events.length} date flashcards with simple memory tricks.`,
      href: `/chapter/${chapter.id}/remember`,
      status: chapterProg
        ? `${chapterProg.flashcardsDone.length}/${chapter.events.length} mastered`
        : `${chapter.events.length} cards`,
    },
    {
      title: "Play",
      description: `Solve ${mcqCount} MCQs, ${chapter.matches.length} matches, Timeline ordering, and Map locating.`,
      href: `/chapter/${chapter.id}/play`,
      status:
        accuracy !== null
          ? `${accuracy}% accuracy${chapterProg?.mapCompleted ? " · Map done" : ""}`
          : "4 games",
    },
    {
      title: "Write",
      description: `Practice ${writtenCount} two-mark & five-mark answers with "Pass first" mode and key-point self-check.`,
      href: `/chapter/${chapter.id}/write`,
      status: chapterProg
        ? `${chapterProg.writtenDone.length}/${writtenCount} practiced`
        : `${writtenCount} questions`,
    },
  ];

  return (
    <main className="space-y-6">
      <PageHeader
        backHref={`/subject/${chapter.subject}`}
        backLabel="History"
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "History", href: `/subject/${chapter.subject}` },
          { label: "Unit 1" },
        ]}
        title={chapter.title}
        subtitle="Go step by step: Learn first, then Remember, Play, and Write."
      />

      <section className="rounded-xl border border-[#e5e7eb] bg-white p-5">
        <ProgressBar value={doneItems} max={totalItems} label="Overall chapter progress" />
      </section>

      {chapterProg && (chapterProg.weakItems.length > 0 || dueCount > 0) && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fde68a] bg-[#fffbeb] p-4">
          <div>
            <p className="font-semibold text-[#92400e]">
              Revision ready ({chapterProg.weakItems.length} missed · {dueCount} due)
            </p>
            <p className="text-sm text-[#b45309]">
              Review your missed questions in Play to build confidence.
            </p>
          </div>
          <Link
            href={`/chapter/${chapter.id}/play`}
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[#b45309] px-4 text-sm font-semibold text-white hover:bg-[#92400e]"
          >
            Revise now
          </Link>
        </section>
      )}

      <section aria-label="Chapter activities" className="space-y-3">
        {activities.map((act) => (
          <Link
            key={act.title}
            href={act.href}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e5e7eb] bg-white p-5 transition-colors hover:border-[#1d4ed8]"
          >
            <div className="max-w-lg">
              <h2 className="text-xl font-bold text-[#111827]">{act.title}</h2>
              <p className="mt-1 text-base text-[#4b5563]">{act.description}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium tabular-nums text-[#4b5563]">{act.status}</span>
              <span className="inline-flex min-h-[48px] items-center rounded-lg bg-[#1d4ed8] px-4 text-base font-semibold text-white">
                Open
              </span>
            </div>
          </Link>
        ))}
      </section>
    </main>
  );
}

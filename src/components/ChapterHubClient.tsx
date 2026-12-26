"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ChapterContent } from "@/lib/content";
import {
  computeAccuracy,
  getChapterProgress,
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
  const totalItems =
    chapter.notes.length +
    chapter.events.length +
    mcqCount +
    (chapter.matches.length > 0 ? 1 : 0);
  const doneItems = chapterProg
    ? chapterProg.notesRead.length +
      chapterProg.flashcardsDone.length +
      chapterProg.mcqCorrect.length +
      (chapterProg.matchesCompleted ? 1 : 0)
    : 0;
  const accuracy = chapterProg ? computeAccuracy(chapterProg) : null;

  const activities = [
    {
      title: "Learn",
      description: `Read ${chapter.notes.length} short notes and tap ${chapter.words.length} highlighted words for meanings.`,
      href: `/chapter/${chapter.id}/learn`,
      status: chapterProg
        ? `${chapterProg.notesRead.length}/${chapter.notes.length} notes read`
        : `${chapter.notes.length} notes`,
      active: true,
    },
    {
      title: "Remember",
      description: `Practice ${chapter.events.length} date flashcards with simple memory tricks.`,
      href: `/chapter/${chapter.id}/remember`,
      status: chapterProg
        ? `${chapterProg.flashcardsDone.length}/${chapter.events.length} mastered`
        : `${chapter.events.length} cards`,
      active: true,
    },
    {
      title: "Play",
      description: `Answer ${mcqCount} book-back MCQs and solve ${chapter.matches.length} match pairs.`,
      href: `/chapter/${chapter.id}/play`,
      status:
        accuracy !== null
          ? `${accuracy}% accuracy${chapterProg?.matchesCompleted ? " · Match done" : ""}`
          : "Quiz & Match",
      active: true,
    },
    {
      title: "Write (Phase 2)",
      description: "2-mark and 5-mark answers with key-point self-check, timeline, and map locating.",
      href: "#",
      status: "Coming in Phase 2",
      active: false,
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
        subtitle="Go step by step: Learn first, then Remember, then Play."
      />

      <section className="rounded-xl border border-[#e5e7eb] bg-white p-5">
        <ProgressBar value={doneItems} max={totalItems} label="Overall chapter progress" />
      </section>

      <section aria-label="Chapter activities" className="space-y-3">
        {activities.map((act) =>
          act.active ? (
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
          ) : (
            <div
              key={act.title}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e5e7eb] bg-[#f3f4f6] p-5 opacity-80"
            >
              <div className="max-w-lg">
                <h2 className="text-xl font-bold text-[#374151]">{act.title}</h2>
                <p className="mt-1 text-base text-[#4b5563]">{act.description}</p>
              </div>
              <span className="rounded-md bg-white px-3 py-1.5 text-sm font-medium text-[#4b5563]">
                {act.status}
              </span>
            </div>
          )
        )}
      </section>
    </main>
  );
}

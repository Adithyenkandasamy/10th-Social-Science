"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ChapterContent } from "@/lib/content";
import { getChapterProgress, loadProgress, markFlashcardDone } from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";
import { ProgressBar } from "@/components/ProgressBar";
import { ActivityCompleteCard } from "@/components/ActivityCompleteCard";

interface RememberClientProps {
  chapter: ChapterContent;
}

export function RememberClient({ chapter }: RememberClientProps) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const state = loadProgress();
    setMasteredIds(getChapterProgress(state, chapter.id).flashcardsDone);
  }, [chapter.id]);

  const cards = chapter.events;
  const current = cards[index];

  function handleMark(known: boolean) {
    if (!current) return;
    const updated = markFlashcardDone(chapter.id, current.id, known);
    setMasteredIds(getChapterProgress(updated, chapter.id).flashcardsDone);
    setFlipped(false);
    setIndex((prev) => (prev + 1 < cards.length ? prev + 1 : 0));
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") {
      setFlipped(false);
      setIndex((prev) => (prev + 1 < cards.length ? prev + 1 : 0));
    } else if (e.key === "ArrowLeft") {
      setFlipped(false);
      setIndex((prev) => (prev - 1 >= 0 ? prev - 1 : cards.length - 1));
    }
  }

  return (
    <main className="space-y-6" onKeyDown={handleKeyDown}>
      <PageHeader
        backHref={`/chapter/${chapter.id}`}
        backLabel="Chapter"
        breadcrumbs={[
          { label: "Home", href: "/social-science" },
          { label: "Unit 1", href: `/chapter/${chapter.id}` },
          { label: "Remember" },
        ]}
        title="3. Remember: Flashcards"
        subtitle="Tap or press Space to flip. Swipe left or right to move between cards."
      />

      <section className="rounded-xl border border-[#e5e7eb] bg-white p-5">
        <ProgressBar value={masteredIds.length} max={cards.length} label="Cards mastered" />
      </section>

      {current && (
        <section className="mx-auto max-w-2xl space-y-4">
          <div className="flex items-center justify-between text-sm text-[#4b5563]">
            <span className="font-semibold tabular-nums">
              Card {index + 1} of {cards.length}
            </span>
            {masteredIds.includes(current.id) && (
              <span className="rounded-md bg-[#f0fdf4] px-2.5 py-1 text-xs font-semibold text-[#15803d]">
                Mastered ✓
              </span>
            )}
          </div>

          <button
            key={`${current.id}-${flipped ? "back" : "front"}`}
            type="button"
            onClick={() => setFlipped((prev) => !prev)}
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
              const diff = endX - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(diff) > 50) {
                setFlipped(false);
                if (diff < 0) {
                  setIndex((prev) => (prev + 1 < cards.length ? prev + 1 : 0));
                } else {
                  setIndex((prev) => (prev - 1 >= 0 ? prev - 1 : cards.length - 1));
                }
              }
            }}
            className="animate-card-flip flex min-h-[260px] w-full flex-col items-center justify-center rounded-2xl border border-[#d1d5db] bg-white p-6 text-center transition-colors hover:border-[#1d4ed8]"
          >
            {!flipped ? (
              <>
                <span className="text-xs font-semibold uppercase tracking-wider text-[#1d4ed8]">
                  Date / Year
                </span>
                <p className="mt-3 text-3xl font-bold tabular-nums text-[#111827] sm:text-4xl">
                  {current.date}
                </p>
                <p className="mt-5 text-sm font-medium text-[#4b5563]">
                  Tap card to see what happened
                </p>
              </>
            ) : (
              <div className="max-w-lg space-y-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#15803d]">
                  {current.date} · Textbook p. {current.page}
                </span>
                <p className="text-xl font-bold leading-snug text-[#111827]">{current.text}</p>
                {current.trick && (
                  <p className="rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3.5 py-2.5 text-sm text-[#92400e]">
                    <span className="font-semibold">Memory trick: </span>
                    {current.trick}
                  </p>
                )}
              </div>
            )}
          </button>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleMark(false)}
              className="min-h-[50px] rounded-xl border border-[#d1d5db] bg-white px-4 text-base font-semibold text-[#374151] hover:bg-[#f3f4f6]"
            >
              Review again
            </button>
            <button
              type="button"
              onClick={() => handleMark(true)}
              className="min-h-[50px] rounded-xl bg-[#1d4ed8] px-4 text-base font-semibold text-white hover:bg-[#1e40af]"
            >
              Got it ✓
            </button>
          </div>
        </section>
      )}

      {masteredIds.length >= cards.length ? (
        <ActivityCompleteCard
          completedTitle="Flashcards completed!"
          learnedSummary={`You mastered all ${cards.length} key dates and events.`}
          nextLabel="Continue to Write"
          nextHref={`/chapter/${chapter.id}/write`}
          chapterHref={`/chapter/${chapter.id}`}
        />
      ) : (
        <div className="flex flex-wrap justify-between gap-3">
          <Link
            href={`/chapter/${chapter.id}`}
            className="inline-flex min-h-[48px] items-center rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151]"
          >
            Back to chapter
          </Link>
          <Link
            href={`/chapter/${chapter.id}/write`}
            className="inline-flex min-h-[48px] items-center rounded-lg border border-[#d1d5db] bg-white px-5 text-base font-semibold text-[#111827] hover:bg-[#f3f4f6]"
          >
            Next: Write →
          </Link>
        </div>
      )}
    </main>
  );
}

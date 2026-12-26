"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ChapterContent } from "@/lib/content";
import {
  getChapterProgress,
  getDueItemIds,
  loadProgress,
  recordMcqAnswer,
  type ChapterProgress,
} from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";

interface ReviseClientProps {
  chapter: ChapterContent;
}

export function ReviseClient({ chapter }: ReviseClientProps) {
  const [prog, setProg] = useState<ChapterProgress | null>(null);
  const [quickIdx, setQuickIdx] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const state = loadProgress();
    setProg(getChapterProgress(state, chapter.id));
  }, [chapter.id]);

  const dueIds = useMemo(() => (prog ? getDueItemIds(prog) : []), [prog]);
  const weakQuestions = useMemo(() => {
    if (!prog) return [];
    const targetIds = new Set([...prog.weakItems, ...dueIds]);
    return chapter.questions.filter((q) => targetIds.has(q.id));
  }, [chapter.questions, dueIds, prog]);

  const dueFlashcards = useMemo(() => {
    if (!prog) return [];
    const targetIds = new Set([...prog.weakItems, ...dueIds]);
    return chapter.events.filter((e) => targetIds.has(e.id));
  }, [chapter.events, dueIds, prog]);

  const quickFive = useMemo(
    () => chapter.questions.filter((q) => q.type === "mcq" || q.type === "tf").slice(0, 5),
    [chapter.questions]
  );

  const currentQuick = quickFive[quickIdx];

  return (
    <main className="space-y-6">
      <PageHeader
        backHref={`/chapter/${chapter.id}`}
        backLabel="Chapter"
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Social Science", href: "/social-science" },
          { label: "Unit 1", href: `/chapter/${chapter.id}` },
          { label: "Revise" },
        ]}
        title="Revise & Strengthen"
        subtitle="Review missed questions, due flashcards, and take a quick 5-question check."
      />

      <section className="rounded-xl border border-[#e5e7eb] bg-white p-5">
        <h2 className="text-lg font-bold text-[#111827]">
          Items to strengthen ({weakQuestions.length + dueFlashcards.length})
        </h2>
        {weakQuestions.length === 0 && dueFlashcards.length === 0 ? (
          <p className="mt-2 text-base text-[#4b5563]">
            Nothing is due right now. Try the 5-question quick revision below!
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {weakQuestions.map((q) => (
              <div key={q.id} className="rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5">
                <p className="font-semibold text-[#111827]">{q.q}</p>
                <p className="mt-1 text-sm text-[#92400e]">
                  Answer: <span className="font-semibold">{q.answer}</span>
                </p>
              </div>
            ))}
            {dueFlashcards.map((ev) => (
              <div key={ev.id} className="rounded-lg border border-[#bfdbfe] bg-[#eff6ff] p-3.5">
                <p className="font-semibold tabular-nums text-[#1e3a8a]">{ev.date}</p>
                <p className="mt-0.5 text-sm text-[#1e40af]">{ev.text}</p>
              </div>
            ))}
            <div className="pt-2">
              <Link
                href={`/chapter/${chapter.id}/play`}
                className="inline-flex min-h-[44px] items-center rounded-lg bg-[#1d4ed8] px-4 text-sm font-semibold text-white"
              >
                Practice missed items in Play →
              </Link>
            </div>
          </div>
        )}
      </section>

      {currentQuick && (
        <section className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
          <div className="mb-2 flex items-center justify-between text-sm text-[#4b5563]">
            <span className="font-semibold">Quick 5-Question Revision</span>
            <span className="tabular-nums">
              {quickIdx + 1} of {quickFive.length}
            </span>
          </div>
          <h3 className="text-xl font-bold text-[#111827]">{currentQuick.q}</h3>

          <div className="mt-4 space-y-2">
            {currentQuick.options.map((opt) => {
              const isSelected = selected === opt;
              const isRight = opt === currentQuick.answer;
              let style = "border-[#d1d5db] bg-white text-[#111827]";
              if (isSelected && isRight) style = "border-[#15803d] bg-[#f0fdf4] text-[#14532d]";
              if (isSelected && !isRight) style = "border-[#b91c1c] bg-[#fef2f2] text-[#7f1d1d]";
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setSelected(opt);
                    const updated = recordMcqAnswer(
                      chapter.id,
                      currentQuick.id,
                      opt === currentQuick.answer,
                      currentQuick.type
                    );
                    setProg(getChapterProgress(updated, chapter.id));
                  }}
                  className={`min-h-[48px] w-full rounded-xl border px-4 py-2.5 text-left text-base font-medium ${style}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setQuickIdx((prev) => (prev + 1 < quickFive.length ? prev + 1 : 0));
              }}
              className="min-h-[44px] rounded-lg bg-[#1d4ed8] px-4 text-sm font-semibold text-white"
            >
              {quickIdx + 1 < quickFive.length ? "Next →" : "Restart quick check"}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}

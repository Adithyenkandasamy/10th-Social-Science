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
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [showHintIds, setShowHintIds] = useState<Record<string, boolean>>({});
  const [tryAnswers, setTryAnswers] = useState<Record<string, string>>({});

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

  const missedPlaces = useMemo(() => {
    if (!prog) return [];
    const targetIds = new Set([...prog.mapMistakes, ...prog.weakItems]);
    return chapter.places.filter((p) => targetIds.has(p.id));
  }, [chapter.places, prog]);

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
        title="5. Revise & Strengthen"
        subtitle="Try each missed question first before revealing the answer and explanation."
      />

      <section className="rounded-xl border border-[#e5e7eb] bg-white p-5">
        <h2 className="text-lg font-bold text-[#111827]">
          Items to strengthen ({weakQuestions.length + dueFlashcards.length + missedPlaces.length})
        </h2>

        {weakQuestions.length === 0 && dueFlashcards.length === 0 && missedPlaces.length === 0 ? (
          <p className="mt-2 text-base text-[#4b5563]">
            Nothing is due right now. Try the 5-question quick revision below!
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {weakQuestions.map((q) => {
              const isRevealed = Boolean(revealedIds[q.id]);
              const isHintShown = Boolean(showHintIds[q.id]);
              const tried = tryAnswers[q.id];

              return (
                <div key={q.id} className="rounded-xl border border-[#fde68a] bg-[#fffbeb] p-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#92400e]">
                    <span className="font-semibold uppercase">{q.marks} mark</span>
                    <span className="tabular-nums">Textbook p. {q.page}</span>
                  </div>
                  <p className="mt-1 font-semibold text-[#111827]">{q.q}</p>

                  {q.options.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {q.options.map((opt) => {
                        const chosen = tried === opt;
                        const right = opt === q.answer;
                        let cls = "border-[#e5e7eb] bg-white text-[#111827]";
                        if (chosen && right) cls = "border-[#15803d] bg-[#f0fdf4] text-[#14532d]";
                        if (chosen && !right) cls = "border-[#b91c1c] bg-[#fef2f2] text-[#7f1d1d]";
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setTryAnswers((prev) => ({ ...prev, [q.id]: opt }));
                              const ok = opt === q.answer;
                              const updated = recordMcqAnswer(chapter.id, q.id, ok, "revise");
                              setProg(getChapterProgress(updated, chapter.id));
                              if (ok) {
                                setRevealedIds((prev) => ({ ...prev, [q.id]: true }));
                              }
                            }}
                            className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-sm font-medium ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setShowHintIds((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                      }
                      className="min-h-[38px] rounded-lg border border-[#fcd34d] bg-white px-3 text-xs font-semibold text-[#92400e]"
                    >
                      {isHintShown ? "Hide hint" : "Check this hint"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedIds((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                      }
                      className="min-h-[38px] rounded-lg bg-[#b45309] px-3 text-xs font-semibold text-white"
                    >
                      {isRevealed ? "Hide answer" : "Reveal answer & explanation"}
                    </button>
                  </div>

                  {isHintShown && (
                    <p className="mt-2.5 text-sm text-[#92400e]">
                      <span className="font-semibold">Hint: </span>
                      {q.hint}
                    </p>
                  )}

                  {isRevealed && (
                    <div className="animate-pop-in mt-3 rounded-lg border border-[#bbf7d0] bg-white p-3 text-sm">
                      <p className="font-semibold text-[#15803d]">Answer: {q.answer}</p>
                      {q.explanation && <p className="mt-1 text-[#374151]">{q.explanation}</p>}
                    </div>
                  )}
                </div>
              );
            })}

            {dueFlashcards.map((ev) => {
              const isRevealed = Boolean(revealedIds[ev.id]);
              return (
                <div key={ev.id} className="rounded-xl border border-[#bfdbfe] bg-[#eff6ff] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold tabular-nums text-[#1e3a8a]">Flashcard: {ev.date}</p>
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedIds((prev) => ({ ...prev, [ev.id]: !prev[ev.id] }))
                      }
                      className="min-h-[36px] rounded-lg bg-[#1d4ed8] px-3 text-xs font-semibold text-white"
                    >
                      {isRevealed ? "Hide" : "Reveal event"}
                    </button>
                  </div>
                  {isRevealed && (
                    <div className="animate-pop-in mt-2 text-sm text-[#1e40af]">
                      <p className="font-medium">{ev.text}</p>
                      {ev.trick && <p className="mt-1 text-xs">Memory trick: {ev.trick}</p>}
                    </div>
                  )}
                </div>
              );
            })}

            {missedPlaces.map((pl) => {
              const isRevealed = Boolean(revealedIds[pl.id]);
              return (
                <div key={pl.id} className="rounded-xl border border-[#fed7aa] bg-[#fff7ed] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-[#c2410c]">Map Place: {pl.name}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedIds((prev) => ({ ...prev, [pl.id]: !prev[pl.id] }))
                        }
                        className="min-h-[36px] rounded-lg bg-[#c2410c] px-3 text-xs font-semibold text-white"
                      >
                        {isRevealed ? "Hide" : "Show hint"}
                      </button>
                      <Link
                        href={`/chapter/${chapter.id}/play?mode=map`}
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-[#fdba74] bg-white px-3 text-xs font-semibold text-[#c2410c]"
                      >
                        Practise on map →
                      </Link>
                    </div>
                  </div>
                  {isRevealed && pl.explanation && (
                    <p className="animate-pop-in mt-2 text-sm text-[#9a3412]">{pl.explanation}</p>
                  )}
                </div>
              );
            })}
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

          {selected && (
            <div
              className={`mt-4 rounded-lg border p-3.5 text-sm ${
                selected === currentQuick.answer
                  ? "animate-pop-in border-[#bbf7d0] bg-[#f0fdf4] text-[#14532d]"
                  : "animate-gentle-nudge border-[#fde68a] bg-[#fffbeb] text-[#92400e]"
              }`}
            >
              <p className="font-semibold">
                {selected === currentQuick.answer
                  ? "Good thinking! You are improving."
                  : `Almost there. Correct answer: ${currentQuick.answer}`}
              </p>
              {currentQuick.explanation && <p className="mt-1">{currentQuick.explanation}</p>}
            </div>
          )}

          <div className="mt-4 flex flex-wrap justify-between gap-2">
            <Link
              href={`/chapter/${chapter.id}`}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151]"
            >
              Back to chapter
            </Link>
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

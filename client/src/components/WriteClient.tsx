"use client";

import { useEffect, useMemo, useState } from "react";
import type { ChapterContent } from "@/lib/content";
import { getChapterProgress, loadProgress, markWrittenDone } from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";
import { ProgressBar } from "@/components/ProgressBar";
import { ActivityCompleteCard } from "@/components/ActivityCompleteCard";

interface WriteClientProps {
  chapter: ChapterContent;
}

export function WriteClient({ chapter }: WriteClientProps) {
  const writtenQuestions = useMemo(
    () => chapter.questions.filter((q) => q.type === "written"),
    [chapter.questions]
  );

  const [doneIds, setDoneIds] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [openHint, setOpenHint] = useState<Record<string, boolean>>({});
  const [openAnswer, setOpenAnswer] = useState<Record<string, boolean>>({});
  const [checkedPoints, setCheckedPoints] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const state = loadProgress();
    setDoneIds(getChapterProgress(state, chapter.id).writtenDone);
  }, [chapter.id]);

  function handleMarkDone(questionId: string) {
    const updated = markWrittenDone(chapter.id, questionId);
    setDoneIds(getChapterProgress(updated, chapter.id).writtenDone);
  }

  return (
    <main className="space-y-6">
      <PageHeader
        backHref={`/chapter/${chapter.id}`}
        backLabel="Chapter"
        breadcrumbs={[
          { label: "Home", href: "/social-science" },
          { label: "Unit 1", href: `/chapter/${chapter.id}` },
          { label: "Write" },
        ]}
        title="4. Write: 2 & 5 Mark Practice"
        subtitle="Think or draft your answer first, then reveal the model answer and tick the key points."
      />

      <section className="rounded-xl border border-[#e5e7eb] bg-white p-5">
        <ProgressBar
          value={doneIds.length}
          max={writtenQuestions.length}
          label="Written answers practiced"
        />
      </section>

      <section className="space-y-4">
        {writtenQuestions.map((q, idx) => {
          const isDone = doneIds.includes(q.id);
          const showHint = Boolean(openHint[q.id]);
          const showAns = Boolean(openAnswer[q.id]);

          return (
            <article
              key={q.id}
              className={`rounded-xl border p-5 sm:p-6 ${
                isDone ? "border-[#bbf7d0] bg-[#f0fdf4]/40" : "border-[#e5e7eb] bg-white"
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-[#4b5563]">
                <span className="font-semibold tabular-nums">
                  Question {idx + 1} · {q.marks} marks
                </span>
                <span className="rounded bg-[#f3f4f6] px-2 py-0.5 text-xs font-medium tabular-nums">
                  Textbook p. {q.page}
                </span>
              </div>

              <h2 className="text-xl font-bold text-[#111827]">{q.q}</h2>

              <div className="mt-4">
                <label htmlFor={`draft-${q.id}`} className="block text-xs font-semibold uppercase tracking-wide text-[#4b5563]">
                  Your thinking / rough notes (optional, stays on your device)
                </label>
                <textarea
                  id={`draft-${q.id}`}
                  rows={3}
                  value={drafts[q.id] || ""}
                  onChange={(e) =>
                    setDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                  }
                  placeholder="Write your key points here or on paper before checking..."
                  className="mt-1.5 w-full rounded-xl border border-[#d1d5db] bg-white p-3 text-base text-[#111827] placeholder:text-[#9ca3af] focus:border-[#1d4ed8] focus:outline-none"
                />
              </div>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setOpenHint((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                  className="min-h-[48px] rounded-xl border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151] hover:bg-[#f3f4f6]"
                >
                  {showHint ? "Hide hint" : "Show hint"}
                </button>
                <button
                  type="button"
                  onClick={() => setOpenAnswer((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                  className="min-h-[48px] rounded-xl bg-[#1d4ed8] px-4 text-sm font-semibold text-white hover:bg-[#1e40af]"
                >
                  {showAns ? "Hide model answer" : "Reveal model answer"}
                </button>
              </div>

              {showHint && (
                <div className="animate-pop-in mt-3 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5 text-sm text-[#92400e]">
                  <span className="font-semibold">Hint: </span>
                  {q.hint}
                </div>
              )}

              {showAns && (
                <div className="animate-pop-in mt-4 space-y-4 rounded-xl border border-[#e5e7eb] bg-[#f8f7f4] p-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#4b5563]">
                      Model Answer
                    </p>
                    <p className="mt-1 text-base leading-relaxed text-[#111827]">{q.answer}</p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#4b5563]">
                      Tick the key points you included
                    </p>
                    <div className="mt-2 space-y-2">
                      {q.keyPoints.map((kp, kpIdx) => {
                        const key = `${q.id}-${kpIdx}`;
                        const checked = Boolean(checkedPoints[key]);
                        return (
                          <label
                            key={key}
                            className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-lg border border-[#e5e7eb] bg-white px-3.5 py-2 text-base text-[#111827]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setCheckedPoints((prev) => ({
                                  ...prev,
                                  [key]: e.target.checked,
                                }))
                              }
                              className="h-5 w-5 accent-[#1d4ed8]"
                            />
                            <span>{kp}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleMarkDone(q.id)}
                      className={`min-h-[48px] rounded-xl px-5 text-sm font-semibold ${
                        isDone
                          ? "border border-[#86efac] bg-white text-[#15803d]"
                          : "bg-[#15803d] text-white hover:bg-[#166534]"
                      }`}
                    >
                      {isDone ? "Practised ✓" : "Mark as practised"}
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {doneIds.length >= writtenQuestions.length && (
        <ActivityCompleteCard
          completedTitle="Writing practice completed!"
          learnedSummary={`You practiced all ${writtenQuestions.length} two-mark and five-mark questions.`}
          nextLabel="Continue to Revise"
          nextHref={`/chapter/${chapter.id}/revise`}
          chapterHref={`/chapter/${chapter.id}`}
        />
      )}
    </main>
  );
}

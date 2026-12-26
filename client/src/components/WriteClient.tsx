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

  const [pathFilter, setPathFilter] = useState<"pass" | "all">("pass");
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const [openHint, setOpenHint] = useState<Record<string, boolean>>({});
  const [openAnswer, setOpenAnswer] = useState<Record<string, boolean>>({});
  const [checkedPoints, setCheckedPoints] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const state = loadProgress();
    setDoneIds(getChapterProgress(state, chapter.id).writtenDone);
  }, [chapter.id]);

  const visibleQuestions = useMemo(() => {
    if (pathFilter === "all") return writtenQuestions;
    const passOnly = writtenQuestions.filter((q) => q.priority === "pass");
    return passOnly.length > 0 ? passOnly : writtenQuestions;
  }, [pathFilter, writtenQuestions]);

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
          { label: "Home", href: "/" },
          { label: "Unit 1", href: `/chapter/${chapter.id}` },
          { label: "Write" },
        ]}
        title="Write: 2 & 5 Mark Practice"
        subtitle="Write your answer on paper first, then reveal the model answer and tick the key points."
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5e7eb] bg-white p-5">
        <div className="min-w-[200px] flex-1">
          <ProgressBar
            value={doneIds.length}
            max={writtenQuestions.length}
            label="Written answers practiced"
          />
        </div>

        <div className="inline-flex rounded-lg border border-[#e5e7eb] bg-[#f8f7f4] p-1">
          <button
            type="button"
            onClick={() => setPathFilter("pass")}
            className={`min-h-[40px] rounded-md px-3 text-sm font-semibold ${
              pathFilter === "pass" ? "bg-[#1d4ed8] text-white" : "text-[#4b5563]"
            }`}
          >
            Pass first
          </button>
          <button
            type="button"
            onClick={() => setPathFilter("all")}
            className={`min-h-[40px] rounded-md px-3 text-sm font-semibold ${
              pathFilter === "all" ? "bg-[#1d4ed8] text-white" : "text-[#4b5563]"
            }`}
          >
            Score more (All)
          </button>
        </div>
      </div>

      <section className="space-y-4">
        {visibleQuestions.map((q, idx) => {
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
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#eff6ff] px-2 py-0.5 text-xs font-semibold uppercase text-[#1d4ed8]">
                    {q.priority === "pass" ? "Pass first" : "Score more"}
                  </span>
                  <span className="rounded bg-[#f3f4f6] px-2 py-0.5 text-xs font-medium tabular-nums">
                    p. {q.page}
                  </span>
                </div>
              </div>

              <h2 className="text-xl font-bold text-[#111827]">{q.q}</h2>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setOpenHint((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                  className="min-h-[44px] rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151] hover:bg-[#f3f4f6]"
                >
                  {showHint ? "Hide hint" : "Show hint"}
                </button>
                <button
                  type="button"
                  onClick={() => setOpenAnswer((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                  className="min-h-[44px] rounded-lg bg-[#1d4ed8] px-4 text-sm font-semibold text-white hover:bg-[#1e40af]"
                >
                  {showAns ? "Hide model answer" : "Show model answer & key points"}
                </button>
              </div>

              {showHint && (
                <div className="mt-3 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5 text-sm text-[#92400e]">
                  <span className="font-semibold">Hint: </span>
                  {q.hint}
                </div>
              )}

              {showAns && (
                <div className="mt-4 space-y-4 rounded-xl border border-[#e5e7eb] bg-[#f8f7f4] p-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#4b5563]">
                      Model Answer
                    </p>
                    <p className="mt-1 text-base leading-relaxed text-[#111827]">{q.answer}</p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#4b5563]">
                      Tick the key points you wrote
                    </p>
                    <div className="mt-2 space-y-2">
                      {q.keyPoints.map((kp, kpIdx) => {
                        const key = `${q.id}-${kpIdx}`;
                        const checked = Boolean(checkedPoints[key]);
                        return (
                          <label
                            key={key}
                            className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-[#e5e7eb] bg-white px-3.5 py-2 text-base text-[#111827]"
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
                      className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold ${
                        isDone
                          ? "border border-[#86efac] bg-white text-[#15803d]"
                          : "bg-[#15803d] text-white hover:bg-[#166534]"
                      }`}
                    >
                      {isDone ? "Practiced ✓" : "Mark as practiced"}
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

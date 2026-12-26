"use client";

import { useEffect, useMemo, useState } from "react";
import type { ChapterContent } from "@/lib/content";
import {
  getChapterProgress,
  loadProgress,
  markMatchesCompleted,
  recordMcqAnswer,
} from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";
import { ProgressBar } from "@/components/ProgressBar";

interface PlayClientProps {
  chapter: ChapterContent;
}

export function PlayClient({ chapter }: PlayClientProps) {
  const mcqs = useMemo(() => chapter.questions.filter((q) => q.type === "mcq"), [chapter.questions]);
  const [mode, setMode] = useState<"mcq" | "match">("mcq");

  // MCQ state
  const [qIdx, setQIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [correctIds, setCorrectIds] = useState<string[]>([]);

  // Match state
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matchedLefts, setMatchedLefts] = useState<string[]>([]);
  const [matchFeedback, setMatchFeedback] = useState<string>("");

  const rightItems = useMemo(() => {
    const items = chapter.matches.map((m) => m.right);
    return [...items].sort((a, b) => a.localeCompare(b));
  }, [chapter.matches]);

  useEffect(() => {
    const state = loadProgress();
    const prog = getChapterProgress(state, chapter.id);
    setCorrectIds(prog.mcqCorrect);
    if (prog.matchesCompleted) {
      setMatchedLefts(chapter.matches.map((m) => m.left));
    }
  }, [chapter.id, chapter.matches]);

  const currentQ = mcqs[qIdx];
  const isCorrectSelection = currentQ && selectedOption === currentQ.answer;

  function handleOptionClick(option: string) {
    if (!currentQ) return;
    setSelectedOption(option);
    const ok = option === currentQ.answer;
    const updated = recordMcqAnswer(chapter.id, currentQ.id, ok);
    setCorrectIds(getChapterProgress(updated, chapter.id).mcqCorrect);
  }

  function handleNextQuestion() {
    setSelectedOption(null);
    setShowHint(false);
    setQIdx((prev) => (prev + 1 < mcqs.length ? prev + 1 : 0));
  }

  function handleMatchRight(rightValue: string) {
    if (!selectedLeft) {
      setMatchFeedback("Pick an item from the left column first.");
      return;
    }
    const pair = chapter.matches.find((m) => m.left === selectedLeft);
    if (pair && pair.right === rightValue) {
      const nextMatched = Array.from(new Set([...matchedLefts, selectedLeft]));
      setMatchedLefts(nextMatched);
      setSelectedLeft(null);
      setMatchFeedback("Correct match!");
      if (nextMatched.length === chapter.matches.length) {
        markMatchesCompleted(chapter.id);
      }
    } else {
      setMatchFeedback("Not a match. Try another pair!");
    }
  }

  function handleResetMatches() {
    setMatchedLefts([]);
    setSelectedLeft(null);
    setMatchFeedback("");
  }

  return (
    <main className="space-y-6">
      <PageHeader
        backHref={`/chapter/${chapter.id}`}
        backLabel="Chapter"
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Unit 1", href: `/chapter/${chapter.id}` },
          { label: "Play" },
        ]}
        title="Play & Practice"
        subtitle="Book-back 1-mark questions and Match the Following."
      />

      <div className="inline-flex rounded-xl border border-[#e5e7eb] bg-white p-1">
        <button
          type="button"
          onClick={() => setMode("mcq")}
          className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors ${
            mode === "mcq" ? "bg-[#1d4ed8] text-white" : "text-[#4b5563] hover:text-[#111827]"
          }`}
        >
          Choose the answer ({mcqs.length})
        </button>
        <button
          type="button"
          onClick={() => setMode("match")}
          className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors ${
            mode === "match" ? "bg-[#1d4ed8] text-white" : "text-[#4b5563] hover:text-[#111827]"
          }`}
        >
          Match the following ({chapter.matches.length})
        </button>
      </div>

      {mode === "mcq" && currentQ && (
        <section className="space-y-5">
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5">
            <ProgressBar value={correctIds.length} max={mcqs.length} label="Questions solved" />
          </div>

          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
            <div className="mb-3 flex items-center justify-between text-sm text-[#4b5563]">
              <span className="font-semibold tabular-nums">
                Question {qIdx + 1} of {mcqs.length}
              </span>
              <span className="rounded bg-[#f3f4f6] px-2 py-0.5 text-xs font-medium tabular-nums">
                1 mark · p. {currentQ.page}
              </span>
            </div>

            <h2 className="text-xl font-bold leading-snug text-[#111827]">{currentQ.q}</h2>

            <div className="mt-5 space-y-2.5">
              {currentQ.options.map((opt, idx) => {
                const isSelected = selectedOption === opt;
                const isRight = opt === currentQ.answer;
                let style = "border-[#d1d5db] bg-white text-[#111827] hover:border-[#1d4ed8]";
                if (isSelected && isRight) {
                  style = "border-[#15803d] bg-[#f0fdf4] text-[#14532d]";
                } else if (isSelected && !isRight) {
                  style = "border-[#b91c1c] bg-[#fef2f2] text-[#7f1d1d]";
                }

                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleOptionClick(opt)}
                    className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-base font-medium transition-colors ${style}`}
                  >
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-current text-xs font-bold">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>

            {selectedOption && (
              <div
                className={`mt-4 rounded-lg border p-3.5 text-base font-medium ${
                  isCorrectSelection
                    ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
                    : "border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]"
                }`}
              >
                {isCorrectSelection
                  ? "Well done! That is the right answer."
                  : "Not quite yet. Check the hint below and try another option!"}
              </div>
            )}

            {showHint && (
              <div className="mt-3 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5 text-sm text-[#92400e]">
                <span className="font-semibold">Hint: </span>
                {currentQ.hint}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setShowHint((prev) => !prev)}
                className="min-h-[44px] rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151] hover:bg-[#f3f4f6]"
              >
                {showHint ? "Hide hint" : "Show hint"}
              </button>

              <button
                type="button"
                onClick={handleNextQuestion}
                className="min-h-[48px] rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
              >
                {qIdx + 1 < mcqs.length ? "Next question →" : "Restart quiz"}
              </button>
            </div>
          </div>
        </section>
      )}

      {mode === "match" && (
        <section className="space-y-4">
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5">
            <ProgressBar
              value={matchedLefts.length}
              max={chapter.matches.length}
              label="Pairs matched"
            />
          </div>

          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
            <p className="mb-4 text-base text-[#4b5563]">
              Tap one item on the left, then tap its match on the right.
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2.5">
                {chapter.matches.map((pair) => {
                  const isMatched = matchedLefts.includes(pair.left);
                  const isSelected = selectedLeft === pair.left;
                  return (
                    <button
                      key={pair.left}
                      type="button"
                      disabled={isMatched}
                      onClick={() => setSelectedLeft(pair.left)}
                      className={`min-h-[52px] w-full rounded-xl border px-4 py-3 text-left text-base font-semibold transition-colors ${
                        isMatched
                          ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
                          : isSelected
                          ? "border-[#1d4ed8] bg-[#eff6ff] text-[#1e3a8a]"
                          : "border-[#d1d5db] bg-white text-[#111827] hover:border-[#1d4ed8]"
                      }`}
                    >
                      {pair.left} {isMatched ? "✓" : ""}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                {rightItems.map((rightVal) => {
                  const matchedPair = chapter.matches.find(
                    (m) => m.right === rightVal && matchedLefts.includes(m.left)
                  );
                  return (
                    <button
                      key={rightVal}
                      type="button"
                      disabled={Boolean(matchedPair)}
                      onClick={() => handleMatchRight(rightVal)}
                      className={`min-h-[52px] w-full rounded-xl border px-4 py-3 text-left text-base font-medium transition-colors ${
                        matchedPair
                          ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
                          : "border-[#d1d5db] bg-white text-[#111827] hover:border-[#1d4ed8]"
                      }`}
                    >
                      {rightVal} {matchedPair ? "✓" : ""}
                    </button>
                  );
                })}
              </div>
            </div>

            {matchFeedback && (
              <p className="mt-4 text-sm font-medium text-[#374151]">{matchFeedback}</p>
            )}

            {matchedLefts.length === chapter.matches.length && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] p-4">
                <span className="text-base font-semibold text-[#15803d]">
                  All 5 pairs matched! Great job.
                </span>
                <button
                  type="button"
                  onClick={handleResetMatches}
                  className="min-h-[40px] rounded-lg border border-[#86efac] bg-white px-3.5 text-sm font-semibold text-[#15803d]"
                >
                  Play again
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

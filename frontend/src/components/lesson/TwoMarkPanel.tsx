"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, RefreshCw, Sparkles } from "lucide-react";
import { CorrectPopCard, DrawTick, WrongShake } from "@/components/animations/feedback";
import { SpeakButton } from "@/components/ui/speak-button";
import { shuffleOptions } from "@/lib/utils";
import type { LessonWritten, TwoMarkState } from "@/lib/api";

interface TwoMarkPanelProps {
  questions: LessonWritten[];
  twoMarkState: TwoMarkState;
  onAction: (
    payload: { question_id: string; mode: "flashcard" | "bowl"; is_correct: boolean },
    el?: HTMLElement | null,
  ) => Promise<{ points_delta: number }>;
  onNextStage?: () => void;
}

const STOP_WORDS = new Set([
  "about", "after", "against", "because", "before", "between", "could", "despite", "every",
  "first", "found", "great", "their", "there", "these", "those", "through", "under", "where",
  "which", "while", "world", "would", "proved", "forced",
]);

interface WordBowlExercise {
  segments: { text: string; blankIndex: number | null }[];
  answers: string[];
  bowl: string[];
}

function pickBlankTokens(
  candidates: { tokenIdx: number; cleanWord: string }[],
  seed: number,
  count: number,
): { tokenIdx: number; cleanWord: string }[] {
  const shuffled = shuffleOptions(candidates, seed + 1);
  const picked: { tokenIdx: number; cleanWord: string }[] = [];
  const seenClean = new Set<string>();
  for (const c of shuffled) {
    const key = c.cleanWord.toLowerCase();
    if (!seenClean.has(key)) {
      seenClean.add(key);
      picked.push(c);
      if (picked.length >= count) break;
    }
  }
  return picked.sort((a, b) => a.tokenIdx - b.tokenIdx);
}

function buildWordBowl(
  answer: string,
  allAnswers: string[],
  seed: number,
): WordBowlExercise {
  const tokens = answer.split(/(\s+)/);
  const candidates: { tokenIdx: number; cleanWord: string }[] = [];

  tokens.forEach((tok, idx) => {
    const clean = tok.replace(/^[^A-Za-z0-9-]+|[^A-Za-z0-9-]+$/g, "");
    if (clean.length >= 4 && !STOP_WORDS.has(clean.toLowerCase())) {
      candidates.push({ tokenIdx: idx, cleanWord: clean });
    }
  });

  const chosenTokenIndices = new Map<number, number>();
  const pickedWords: string[] = [];
  const uniqueCandidateCount = new Set(candidates.map((c) => c.cleanWord.toLowerCase())).size;
  const count = Math.min(3, uniqueCandidateCount);

  if (count > 0) {
    let chosen = pickBlankTokens(candidates, seed, count);
    if (seed > 0 && uniqueCandidateCount > count) {
      const prev = pickBlankTokens(candidates, seed - 1, count);
      const prevSig = prev.map((c) => c.tokenIdx).join(",");
      let extra = 1;
      while (chosen.map((c) => c.tokenIdx).join(",") === prevSig && extra <= 6) {
        chosen = pickBlankTokens(candidates, seed + extra * 7, count);
        extra++;
      }
    }
    chosen.forEach((c, bIdx) => {
      chosenTokenIndices.set(c.tokenIdx, bIdx);
      pickedWords.push(c.cleanWord);
    });
  }

  const distractorPool: string[] = [];
  const seenWords = new Set(pickedWords.map((w) => w.toLowerCase()));
  for (const other of allAnswers) {
    for (const tok of other.split(/\s+/)) {
      const clean = tok.replace(/^[^A-Za-z0-9-]+|[^A-Za-z0-9-]+$/g, "");
      const lower = clean.toLowerCase();
      if (clean.length >= 4 && !STOP_WORDS.has(lower) && !seenWords.has(lower)) {
        seenWords.add(lower);
        distractorPool.push(clean);
      }
    }
  }

  const distractors = shuffleOptions(distractorPool, seed + 2).slice(0, 3);
  const rawBowl = [...pickedWords, ...distractors];
  const bowl = shuffleOptions(rawBowl, seed + 3);

  const segments: { text: string; blankIndex: number | null }[] = [];
  tokens.forEach((tok, idx) => {
    const bIdx = chosenTokenIndices.get(idx);
    if (bIdx !== undefined) {
      const clean = pickedWords[bIdx];
      const pos = tok.indexOf(clean);
      const prefix = pos > 0 ? tok.slice(0, pos) : "";
      const suffix = pos >= 0 ? tok.slice(pos + clean.length) : "";
      if (prefix) segments.push({ text: prefix, blankIndex: null });
      segments.push({ text: clean, blankIndex: bIdx });
      if (suffix) segments.push({ text: suffix, blankIndex: null });
    } else {
      segments.push({ text: tok, blankIndex: null });
    }
  });

  return { segments, answers: pickedWords, bowl };
}

type TwoMarkStep = "read" | "recall" | "bowl";

export function TwoMarkPanel({
  questions,
  twoMarkState,
  onAction,
  onNextStage,
}: TwoMarkPanelProps) {
  const [qIdx, setQIdx] = React.useState(0);
  const [step, setStep] = React.useState<TwoMarkStep>("read");
  const [recallRevealed, setRecallRevealed] = React.useState(false);

  // Word bowl state
  const [roundSeed, setRoundSeed] = React.useState(0);
  const [filledBlanks, setFilledBlanks] = React.useState<string[]>([]);
  const [activeBlankIdx, setActiveBlankIdx] = React.useState(0);
  const [bowlResult, setBowlResult] = React.useState<{
    correct: boolean;
    delta: number;
  } | null>(null);
  const [bowlShake, setBowlShake] = React.useState(0);

  const safeIdx = Math.min(qIdx, Math.max(0, questions.length - 1));
  const currentQ = questions[safeIdx];
  const currentQId = currentQ ? currentQ.id || `2m-${safeIdx}` : "";
  const allAnswers = React.useMemo(() => questions.map((q) => q.answer), [questions]);

  const exercise = React.useMemo(() => {
    if (!currentQ) return null;
    return buildWordBowl(currentQ.answer, allAnswers, roundSeed + safeIdx);
  }, [currentQ, allAnswers, roundSeed, safeIdx]);

  React.useEffect(() => {
    if (exercise) {
      setFilledBlanks(Array(exercise.answers.length).fill(""));
      setActiveBlankIdx(0);
      setBowlResult(null);
    }
  }, [exercise]);

  function selectQuestion(nextIdx: number) {
    setQIdx(nextIdx);
    setStep("read");
    setRecallRevealed(false);
    setBowlResult(null);
  }

  function goNextQuestion() {
    if (safeIdx < questions.length - 1) {
      selectQuestion(safeIdx + 1);
    } else if (onNextStage) {
      onNextStage();
    }
  }

  async function handleBowlCheck(el: HTMLButtonElement) {
    if (!exercise || !currentQId) return;
    const isCorrect = exercise.answers.every(
      (ans, idx) => (filledBlanks[idx] || "").toLowerCase() === ans.toLowerCase(),
    );
    const res = await onAction(
      { question_id: currentQId, mode: "bowl", is_correct: isCorrect },
      el,
    );
    setBowlResult({ correct: isCorrect, delta: res.points_delta });
    if (!isCorrect) setBowlShake((k) => k + 1);
  }

  const solvedSet = React.useMemo(
    () => new Set(twoMarkState.bowl_solved),
    [twoMarkState.bowl_solved],
  );

  if (!currentQ) return null;

  const isLastQ = safeIdx >= questions.length - 1;
  const stepNumber = step === "read" ? 1 : step === "recall" ? 2 : 3;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Compact Question Selector (Q1..Qn) + quiet step indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E7F3] bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {questions.map((q, idx) => {
            const id = q.id || `2m-${idx}`;
            const active = idx === safeIdx;
            const done = solvedSet.has(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectQuestion(idx)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
                  active
                    ? "bg-[#4F46E5] text-white"
                    : done
                      ? "bg-[#DCFCE7] text-[#16A34A]"
                      : "bg-[#F7F8FC] text-[#5B6785] hover:bg-[#EEF0FA]"
                }`}
              >
                <span>Q{idx + 1}</span>
                {done && !active && <CheckCircle2 className="h-3 w-3" />}
              </button>
            );
          })}
        </div>

        <span className="text-xs font-semibold text-[#5B6785]">
          Step {stepNumber} of 3 ·{" "}
          {step === "read" ? "Read" : step === "recall" ? "Recall" : "Word Bowl"}
        </span>
      </div>

      {/* Step 1: Read Q & Answer -> Test myself */}
      {step === "read" && (
        <div className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <h3 className="text-xl font-bold leading-snug text-[#1E2A4A]">{currentQ.q}</h3>
            <SpeakButton
              speechId={`2m-read-${currentQId}`}
              text={`${currentQ.q}. ${currentQ.answer}`}
              label="Listen"
            />
          </div>

          <p className="rounded-xl bg-[#F7F8FC] p-5 text-base leading-relaxed text-[#475569]">
            {currentQ.answer}
          </p>

          <div className="flex items-center justify-between border-t border-[#E2E7F3] pt-4">
            <button
              type="button"
              disabled={safeIdx === 0}
              onClick={() => selectQuestion(Math.max(0, safeIdx - 1))}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E7F3] bg-white px-4 py-2.5 text-sm font-semibold text-[#5B6785] disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Previous</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRecallRevealed(false);
                setStep("recall");
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA]"
            >
              <span>Test myself</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Recall Flashcard -> Word Bowl */}
      {step === "recall" && (
        <div className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <h3 className="text-xl font-bold leading-snug text-[#1E2A4A]">{currentQ.q}</h3>
            <SpeakButton
              speechId={`2m-rec-${currentQId}-${recallRevealed ? "a" : "q"}`}
              text={recallRevealed ? `${currentQ.q}. ${currentQ.answer}` : currentQ.q}
              label="Listen"
            />
          </div>

          {!recallRevealed ? (
            <button
              type="button"
              onClick={() => setRecallRevealed(true)}
              className="flex min-h-32 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#D4DCEB] bg-[#F7F8FC] p-6 text-sm font-semibold text-[#4F46E5] transition-colors hover:border-[#4F46E5] hover:bg-[#EEF0FA]"
            >
              <Eye className="h-5 w-5" />
              <span>Say the answer in your mind, then click to reveal</span>
            </button>
          ) : (
            <div className="rounded-xl bg-[#F7F8FC] p-5 text-base leading-relaxed text-[#1E2A4A]">
              {currentQ.answer}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[#E2E7F3] pt-4">
            <button
              type="button"
              onClick={() => setStep("read")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E7F3] bg-white px-4 py-2.5 text-sm font-semibold text-[#5B6785]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to read</span>
            </button>

            {recallRevealed && (
              <button
                type="button"
                onClick={async () => {
                  await onAction({
                    question_id: currentQId,
                    mode: "flashcard",
                    is_correct: true,
                  });
                  setStep("bowl");
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA]"
              >
                <span>Word Bowl</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Step 3: Word Bowl -> Next Question */}
      {step === "bowl" && exercise && (
        <WrongShake shakeKey={bowlShake}>
          <CorrectPopCard
            popping={Boolean(bowlResult?.correct)}
            className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-bold text-[#1E2A4A]">{currentQ.q}</h3>
              <button
                type="button"
                onClick={() => setRoundSeed((s) => s + 1)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E7F3] bg-[#F7F8FC] px-3 py-1.5 text-xs font-semibold text-[#1E2A4A] hover:bg-[#EEF0FA]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Change blanks</span>
              </button>
            </div>

            <p className="rounded-2xl border border-[#E2E7F3] bg-[#F7F8FC] p-5 text-base leading-loose text-[#1E2A4A]">
              {exercise.segments.map((seg, sIdx) => {
                if (seg.blankIndex === null) {
                  return <span key={sIdx}>{seg.text}</span>;
                }
                const bIdx = seg.blankIndex;
                const val = filledBlanks[bIdx];
                const isActive = activeBlankIdx === bIdx && !bowlResult;
                const isRightBlank =
                  bowlResult && val?.toLowerCase() === exercise.answers[bIdx].toLowerCase();
                return (
                  <button
                    key={sIdx}
                    type="button"
                    disabled={Boolean(bowlResult)}
                    onClick={() => {
                      if (val) {
                        setFilledBlanks((prev) => {
                          const next = [...prev];
                          next[bIdx] = "";
                          return next;
                        });
                      }
                      setActiveBlankIdx(bIdx);
                    }}
                    className={`mx-1 inline-flex min-w-24 cursor-pointer items-center justify-center rounded-lg border px-2.5 py-0.5 text-sm font-bold transition-colors ${
                      bowlResult
                        ? isRightBlank
                          ? "border-[#16A34A] bg-[#DCFCE7] text-[#16A34A]"
                          : "border-[#E5484D] bg-[#FEE2E2] text-[#E5484D]"
                        : isActive
                          ? "border-[#4F46E5] bg-[#EEF0FA] text-[#4F46E5] ring-2 ring-[#4F46E5]/25"
                          : val
                            ? "border-[#4F46E5]/50 bg-white text-[#1E2A4A]"
                            : "border-dashed border-[#94A3B8] bg-white text-[#94A3B8]"
                    }`}
                  >
                    {val || `____ (${bIdx + 1})`}
                  </button>
                );
              })}
            </p>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#5B6785]">
                Tap a word to fill blank {activeBlankIdx + 1}
              </p>
              <div className="flex flex-wrap gap-2.5">
                {exercise.bowl.map((word, wIdx) => {
                  const used = filledBlanks.some(
                    (f) => f.toLowerCase() === word.toLowerCase(),
                  );
                  return (
                    <button
                      key={`${word}-${wIdx}`}
                      type="button"
                      disabled={used || Boolean(bowlResult)}
                      onClick={() => {
                        const targetSlot = !filledBlanks[activeBlankIdx]
                          ? activeBlankIdx
                          : filledBlanks.findIndex((f) => !f);
                        if (targetSlot === -1) return;
                        setFilledBlanks((prev) => {
                          const next = [...prev];
                          next[targetSlot] = word;
                          const nextEmpty = next.findIndex((f) => !f);
                          if (nextEmpty !== -1) setActiveBlankIdx(nextEmpty);
                          return next;
                        });
                      }}
                      className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                        used
                          ? "border-[#E2E7F3] bg-[#EFF2F9] text-[#94A3B8]"
                          : "border-[#E2E7F3] bg-white text-[#1E2A4A] hover:border-[#4F46E5] hover:bg-[#EEF0FA]"
                      }`}
                    >
                      {word}
                    </button>
                  );
                })}
              </div>
            </div>

            {!bowlResult ? (
              <div className="flex items-center justify-between border-t border-[#E2E7F3] pt-4">
                <button
                  type="button"
                  onClick={() => setStep("recall")}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E7F3] bg-white px-4 py-2 text-xs font-semibold text-[#5B6785]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  disabled={filledBlanks.some((f) => !f)}
                  onClick={(e) => void handleBowlCheck(e.currentTarget)}
                  className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-6 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Check Answer</span>
                </button>
              </div>
            ) : (
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  bowlResult.correct
                    ? "border-[#BBF7D0] bg-[#F0FDF4]"
                    : "border-[#FECACA] bg-[#FEF2F2]"
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  {bowlResult.correct ? (
                    <>
                      <DrawTick />
                      <span className="text-[#16A34A]">
                        Great! All blanks right!{" "}
                        {bowlResult.delta > 0 ? `+${bowlResult.delta} pts` : ""}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#E5484D]">
                      Check the highlighted blanks and try new blanks (+5).
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  {!bowlResult.correct && (
                    <button
                      type="button"
                      onClick={() => setRoundSeed((s) => s + 1)}
                      className="cursor-pointer rounded-xl bg-[#4F46E5] px-4 py-2 text-sm font-semibold text-white"
                    >
                      Try new blanks (+5)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={goNextQuestion}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#16A34A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#15803D]"
                  >
                    <span>
                      {!isLastQ
                        ? "Next Question"
                        : onNextStage
                          ? "Continue to 5 Marks"
                          : "Done"}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </CorrectPopCard>
        </WrongShake>
      )}
    </div>
  );
}

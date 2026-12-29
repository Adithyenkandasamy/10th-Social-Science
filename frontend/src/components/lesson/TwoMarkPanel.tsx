"use client";

import * as React from "react";
import { CheckCircle2, Layers, RefreshCw, RotateCw, Sparkles } from "lucide-react";
import { CorrectPopCard, DrawTick, WrongShake } from "@/components/animations/feedback";
import { SpeakButton } from "@/components/ui/speak-button";
import type { LessonWritten, TwoMarkState } from "@/lib/api";

interface TwoMarkPanelProps {
  questions: LessonWritten[];
  twoMarkState: TwoMarkState;
  onAction: (
    payload: { question_id: string; mode: "flashcard" | "bowl"; is_correct: boolean },
    el?: HTMLElement | null,
  ) => Promise<{ points_delta: number }>;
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

function buildWordBowl(
  answer: string,
  allAnswers: string[],
  seed: number,
): WordBowlExercise {
  // Tokenize words cleanly while preserving punctuation
  const tokens = answer.split(/(\s+)/);
  const candidates: { tokenIdx: number; cleanWord: string }[] = [];

  tokens.forEach((tok, idx) => {
    const clean = tok.replace(/^[^A-Za-z0-9-]+|[^A-Za-z0-9-]+$/g, "");
    if (clean.length >= 4 && !STOP_WORDS.has(clean.toLowerCase())) {
      candidates.push({ tokenIdx: idx, cleanWord: clean });
    }
  });

  // Deterministic seed-based pick of up to 3 distinct blanks (changes every round!)
  const chosenTokenIndices = new Map<number, number>();
  const pickedWords: string[] = [];
  if (candidates.length > 0) {
    const count = Math.min(3, candidates.length);
    const seenClean = new Set<string>();
    let cursor = (seed * 5 + 1) % candidates.length;
    let guard = 0;
    while (pickedWords.length < count && guard < candidates.length * 3) {
      const c = candidates[cursor % candidates.length];
      if (!seenClean.has(c.cleanWord.toLowerCase())) {
        seenClean.add(c.cleanWord.toLowerCase());
        chosenTokenIndices.set(c.tokenIdx, pickedWords.length);
        pickedWords.push(c.cleanWord);
      }
      cursor += Math.max(1, Math.floor(candidates.length / 3)) + (seed % 2);
      guard++;
    }
  }

  // Distractors from other 2-mark answers
  const distractorPool: string[] = [];
  const lowerPicked = new Set(pickedWords.map((w) => w.toLowerCase()));
  for (const other of allAnswers) {
    for (const tok of other.split(/\s+/)) {
      const clean = tok.replace(/^[^A-Za-z0-9-]+|[^A-Za-z0-9-]+$/g, "");
      if (
        clean.length >= 4 &&
        !STOP_WORDS.has(clean.toLowerCase()) &&
        !lowerPicked.has(clean.toLowerCase()) &&
        !distractorPool.includes(clean)
      ) {
        distractorPool.push(clean);
      }
    }
  }

  const distractors = distractorPool.slice((seed * 2) % Math.max(1, distractorPool.length - 3), (seed * 2) % Math.max(1, distractorPool.length - 3) + 3);
  const rawBowl = [...pickedWords, ...(distractors.length > 0 ? distractors : distractorPool.slice(0, 3))];
  // Shuffle deterministically by seed
  const bowl = [...rawBowl];
  for (let i = bowl.length - 1; i > 0; i--) {
    const j = (seed * 17 + i * 11) % (i + 1);
    [bowl[i], bowl[j]] = [bowl[j], bowl[i]];
  }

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

export function TwoMarkPanel({ questions, twoMarkState, onAction }: TwoMarkPanelProps) {
  const [subMode, setSubMode] = React.useState<"qa" | "flashcards" | "bowl">("qa");

  // Flashcards
  const [cardIdx, setCardIdx] = React.useState(0);
  const [flipped, setFlipped] = React.useState(false);

  // Word bowl state
  const [bowlQIdx, setBowlQIdx] = React.useState(0);
  const [roundSeed, setRoundSeed] = React.useState(0);
  const [filledBlanks, setFilledBlanks] = React.useState<string[]>([]);
  const [activeBlankIdx, setActiveBlankIdx] = React.useState(0);
  const [bowlResult, setBowlResult] = React.useState<{
    correct: boolean;
    delta: number;
  } | null>(null);
  const [bowlShake, setBowlShake] = React.useState(0);

  const currentBowlQ = questions[bowlQIdx];
  const currentBowlId = currentBowlQ ? currentBowlQ.id || `2m-${bowlQIdx}` : "";
  const allAnswers = React.useMemo(() => questions.map((q) => q.answer), [questions]);

  const exercise = React.useMemo(() => {
    if (!currentBowlQ) return null;
    return buildWordBowl(currentBowlQ.answer, allAnswers, roundSeed + bowlQIdx);
  }, [currentBowlQ, allAnswers, roundSeed, bowlQIdx]);

  React.useEffect(() => {
    if (exercise) {
      setFilledBlanks(Array(exercise.answers.length).fill(""));
      setActiveBlankIdx(0);
      setBowlResult(null);
    }
  }, [exercise]);

  async function handleBowlCheck(el: HTMLButtonElement) {
    if (!exercise || !currentBowlId) return;
    const isCorrect = exercise.answers.every(
      (ans, idx) => (filledBlanks[idx] || "").toLowerCase() === ans.toLowerCase(),
    );
    const res = await onAction(
      { question_id: currentBowlId, mode: "bowl", is_correct: isCorrect },
      el,
    );
    setBowlResult({ correct: isCorrect, delta: res.points_delta });
    if (!isCorrect) setBowlShake((k) => k + 1);
  }

  function handleNewBlanks() {
    setRoundSeed((s) => s + 1);
  }

  const knownSet = React.useMemo(
    () => new Set(twoMarkState.flashcards_known),
    [twoMarkState.flashcards_known],
  );
  const solvedSet = React.useMemo(
    () => new Set(twoMarkState.bowl_solved),
    [twoMarkState.bowl_solved],
  );

  const currentCard = questions[cardIdx];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-2xl border border-[#E2E7F3] bg-white p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubMode("qa")}
            className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold ${
              subMode === "qa" ? "bg-[#4F46E5] text-white" : "bg-[#F7F8FC] text-[#1E2A4A]"
            }`}
          >
            1. Q &amp; A ({questions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubMode("flashcards")}
            className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold ${
              subMode === "flashcards"
                ? "bg-[#4F46E5] text-white"
                : "bg-[#F7F8FC] text-[#1E2A4A]"
            }`}
          >
            2. Flashcards ({knownSet.size}/{questions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubMode("bowl")}
            className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold ${
              subMode === "bowl" ? "bg-[#4F46E5] text-white" : "bg-[#F7F8FC] text-[#1E2A4A]"
            }`}
          >
            3. Word Bowl ({solvedSet.size}/{questions.length})
          </button>
        </div>
      </div>

      {/* 1. Q & A (NO reading animation) */}
      {subMode === "qa" && (
        <div className="grid grid-cols-2 gap-4">
          {questions.map((q, idx) => {
            const qid = q.id || `2m-${idx}`;
            return (
              <div
                key={qid}
                className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full bg-[#EEF0FA] px-2.5 py-0.5 text-xs font-bold text-[#4F46E5]">
                    2 Marks · Q{idx + 1} · p.{q.page}
                  </span>
                  <SpeakButton
                    speechId={`2m-qa-${qid}`}
                    text={`${q.q} Answer: ${q.answer}`}
                    label="question and answer"
                    compact
                  />
                </div>
                <h3 className="text-base font-bold text-[#1E2A4A]">{q.q}</h3>
                <p className="rounded-xl bg-[#F7F8FC] p-3.5 text-sm leading-relaxed text-[#475569]">
                  {q.answer}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* 2. Flashcards */}
      {subMode === "flashcards" && currentCard && (
        <div className="mx-auto max-w-2xl space-y-4">
          <div
            onClick={() => setFlipped((f) => !f)}
            className="cursor-pointer rounded-2xl border-2 border-[#E2E7F3] bg-white p-8 transition-colors hover:border-[#4F46E5]"
          >
            <div className="mb-4 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF0FA] px-3 py-1 text-xs font-bold text-[#4F46E5]">
                <Layers className="h-3.5 w-3.5" />
                {flipped ? "Answer" : `Question ${cardIdx + 1} of ${questions.length}`}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5B6785]">
                <RotateCw className="h-3.5 w-3.5" />
                Click card to flip
              </span>
            </div>
            <div className="min-h-36 flex items-center justify-center text-center">
              {!flipped ? (
                <p className="text-xl font-bold text-[#1E2A4A]">{currentCard.q}</p>
              ) : (
                <p className="text-base leading-relaxed text-[#1E2A4A]">{currentCard.answer}</p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setFlipped(false);
                setCardIdx((i) => (i + 1) % questions.length);
              }}
              className="h-11 flex-1 cursor-pointer rounded-xl border border-[#E2E7F3] bg-white text-sm font-semibold text-[#1E2A4A]"
            >
              Skip / Next
            </button>
            <button
              type="button"
              onClick={async () => {
                const qid = currentCard.id || `2m-${cardIdx}`;
                await onAction({ question_id: qid, mode: "flashcard", is_correct: true });
                setFlipped(false);
                setCardIdx((i) => (i + 1) % questions.length);
              }}
              className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#16A34A] text-sm font-semibold text-white"
            >
              <CheckCircle2 className="h-4 w-4" />
              Reviewed · Next Card
            </button>
          </div>
        </div>
      )}

      {/* 3. Fill missing words from Word Bowl (blanks change every round!) */}
      {subMode === "bowl" && currentBowlQ && exercise && (
        <WrongShake shakeKey={bowlShake}>
          <CorrectPopCard
            popping={Boolean(bowlResult?.correct)}
            className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#4F46E5]">
                  Word Bowl · Question {bowlQIdx + 1} of {questions.length}
                </span>
                <h3 className="mt-1 text-lg font-bold text-[#1E2A4A]">{currentBowlQ.q}</h3>
              </div>
              <button
                type="button"
                onClick={handleNewBlanks}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E7F3] bg-[#F7F8FC] px-3.5 py-2 text-xs font-semibold text-[#1E2A4A] hover:bg-[#EEF0FA]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Change blanks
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

            {/* Word Bowl */}
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#5B6785]">
                Word Bowl — tap a word to fill blank {activeBlankIdx + 1}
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
                        const targetSlot =
                          !filledBlanks[activeBlankIdx]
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
              <div className="flex items-center justify-between">
                <div className="flex gap-2">
                  {questions.map((q, qIdx) => (
                    <button
                      key={q.id || qIdx}
                      type="button"
                      onClick={() => setBowlQIdx(qIdx)}
                      className={`h-8 w-8 cursor-pointer rounded-lg text-xs font-bold ${
                        qIdx === bowlQIdx
                          ? "bg-[#4F46E5] text-white"
                          : solvedSet.has(q.id || `2m-${qIdx}`)
                            ? "bg-[#DCFCE7] text-[#16A34A]"
                            : "bg-[#EFF2F9] text-[#5B6785]"
                      }`}
                    >
                      {qIdx + 1}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={filledBlanks.some((f) => !f)}
                  onClick={(e) => void handleBowlCheck(e.currentTarget)}
                  className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-6 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  Check Answer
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
                      Correct words: {exercise.answers.join(", ")}
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleNewBlanks}
                    className="cursor-pointer rounded-xl border border-[#E2E7F3] bg-white px-4 py-2 text-sm font-semibold"
                  >
                    Try new blanks (+5)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBowlQIdx((i) => (i + 1) % questions.length)}
                    className="cursor-pointer rounded-xl bg-[#4F46E5] px-5 py-2 text-sm font-semibold text-white"
                  >
                    Next Question →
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

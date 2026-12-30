"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, Sparkles } from "lucide-react";
import { CorrectPopCard, DrawTick, WrongShake } from "@/components/animations/feedback";
import { SpeakButton } from "@/components/ui/speak-button";
import { shuffleOptions } from "@/lib/utils";
import type {
  LessonFill,
  LessonMatch,
  LessonMcq,
  LessonStatement,
  PracticeState,
} from "@/lib/api";

interface OneMarkPanelProps {
  mcq: LessonMcq[];
  fill: LessonFill[];
  statements: LessonStatement[];
  match: LessonMatch[];
  studiedFirst: boolean;
  practiceState: PracticeState;
  onMarkStudied: () => Promise<void>;
  onAnswer: (
    payload: {
      question_id: string;
      kind: "mcq" | "fill" | "stmt" | "match";
      answer: string;
      is_correct: boolean;
    },
    triggerEl?: HTMLElement | null,
  ) => Promise<{ points_delta: number }>;
  onNextStage?: () => void;
}

type ChoiceOrFillItem =
  | {
      type: "choice";
      id: string;
      kind: "mcq" | "stmt";
      question: string;
      items: string[];
      options: string[];
      answer: string;
      explanation: string;
      studyPrompt: string;
      studyAnswer: string;
    }
  | {
      type: "fill";
      id: string;
      kind: "fill";
      question: string;
      options: string[];
      answer: string;
      accepted: string[];
      explanation: string;
      studyPrompt: string;
      studyAnswer: string;
    };

type MatchStudyItem = {
  type: "match";
  id: string;
  kind: "match";
  left: string;
  right: string;
  explanation: string;
  studyPrompt: string;
  studyAnswer: string;
};

type BatchItem = ChoiceOrFillItem | MatchStudyItem;

type PracticeStep =
  | { kind: "single"; item: ChoiceOrFillItem }
  | { kind: "match_group"; items: MatchStudyItem[] };

const BATCH_SIZE = 5;

function buildPracticeSteps(items: BatchItem[]): PracticeStep[] {
  const steps: PracticeStep[] = [];
  let matchBuffer: MatchStudyItem[] = [];

  for (const item of items) {
    if (item.type === "match") {
      matchBuffer.push(item);
    } else {
      if (matchBuffer.length > 0) {
        steps.push({ kind: "match_group", items: matchBuffer });
        matchBuffer = [];
      }
      steps.push({ kind: "single", item });
    }
  }
  if (matchBuffer.length > 0) {
    steps.push({ kind: "match_group", items: matchBuffer });
  }
  return steps;
}

export function OneMarkPanel({
  mcq,
  fill,
  statements,
  match,
  studiedFirst,
  practiceState,
  onMarkStudied,
  onAnswer,
  onNextStage,
}: OneMarkPanelProps) {
  const allItems: BatchItem[] = React.useMemo(
    () => [
      ...mcq.map((m, i) => ({
        type: "choice" as const,
        id: m.id || `mcq-${i}`,
        kind: "mcq" as const,
        question: m.q,
        items: [] as string[],
        options: m.options,
        answer: m.answer,
        explanation: m.explanation || "",
        studyPrompt: m.q,
        studyAnswer: m.explanation || m.answer,
      })),
      ...statements.map((s, i) => ({
        type: "choice" as const,
        id: s.id || `stmt-${i}`,
        kind: "stmt" as const,
        question: s.q,
        items: s.items,
        options: s.options,
        answer: s.answer,
        explanation: s.explanation || "",
        studyPrompt: `${s.q} ${s.items.join(" ")}`,
        studyAnswer: s.explanation || s.answer,
      })),
      ...fill.map((f, i) => ({
        type: "fill" as const,
        id: f.id || `fill-${i}`,
        kind: "fill" as const,
        question: f.q,
        options: f.options && f.options.length > 0 ? f.options : [f.answer],
        answer: f.answer,
        accepted: f.accepted || [],
        explanation: f.explanation || "",
        studyPrompt: f.q,
        studyAnswer: f.explanation ? `${f.answer} — ${f.explanation}` : f.answer,
      })),
      ...match.map((m, i) => ({
        type: "match" as const,
        id: m.id || `match-${i}`,
        kind: "match" as const,
        left: m.left,
        right: m.right,
        explanation: m.explanation || "",
        studyPrompt: m.left,
        studyAnswer: m.explanation ? `${m.right} — ${m.explanation}` : m.right,
      })),
    ],
    [mcq, statements, fill, match],
  );

  const batches = React.useMemo(() => {
    const out: BatchItem[][] = [];
    for (let i = 0; i < allItems.length; i += BATCH_SIZE) {
      out.push(allItems.slice(i, i + BATCH_SIZE));
    }
    return out;
  }, [allItems]);

  const firstUnansweredBatch = React.useMemo(() => {
    const idx = batches.findIndex((batch) =>
      batch.some((item) => !practiceState.answers?.[item.id]?.correct),
    );
    return idx >= 0 ? idx : 0;
  }, [batches, practiceState.answers]);

  const [phase, setPhase] = React.useState<"study" | "practice">(
    studiedFirst ? "practice" : "study",
  );
  const [batchIdx, setBatchIdx] = React.useState<number>(
    studiedFirst ? firstUnansweredBatch : 0,
  );
  const [studyIdx, setStudyIdx] = React.useState(0);
  const [readCounts, setReadCounts] = React.useState<Record<string, number>>({});

  // Practice step state
  const [practiceStepIdx, setPracticeStepIdx] = React.useState(0);
  const [retrySeed, setRetrySeed] = React.useState(0);
  const [feedback, setFeedback] = React.useState<{
    chosen: string;
    correct: boolean;
    delta: number;
  } | null>(null);
  const [showAnswer, setShowAnswer] = React.useState(false);
  const [shakeKey, setShakeKey] = React.useState(0);

  // Match-group state inside Step B
  const [selectedLeftId, setSelectedLeftId] = React.useState<string | null>(null);
  const [matchedInGroup, setMatchedInGroup] = React.useState<Record<string, boolean>>({});
  const [revealedMatchPairs, setRevealedMatchPairs] = React.useState<Record<string, boolean>>({});
  const [matchFeedback, setMatchFeedback] = React.useState<{
    correct: boolean;
    message: string;
    delta: number;
  } | null>(null);

  const currentBatch = React.useMemo(() => batches[batchIdx] || [], [batches, batchIdx]);
  const practiceSteps = React.useMemo(() => buildPracticeSteps(currentBatch), [currentBatch]);
  const currentStep = practiceSteps[practiceStepIdx];
  const currentSingle = currentStep?.kind === "single" ? currentStep.item : null;

  const displayedOptions = React.useMemo(() => {
    if (!currentSingle) return [];
    return shuffleOptions(currentSingle.options, retrySeed);
  }, [currentSingle, retrySeed]);

  const shuffledGroupRights = React.useMemo(() => {
    if (!currentStep || currentStep.kind !== "match_group") return [];
    return shuffleOptions(
      currentStep.items.map((m) => ({ id: m.id, right: m.right })),
      1,
    );
  }, [currentStep]);

  function resetPracticeTransient() {
    setFeedback(null);
    setShowAnswer(false);
    setRetrySeed(0);
    setSelectedLeftId(null);
    setMatchedInGroup({});
    setRevealedMatchPairs({});
    setMatchFeedback(null);
  }

  function advanceAfterPracticeStep() {
    resetPracticeTransient();
    if (practiceStepIdx < practiceSteps.length - 1) {
      setPracticeStepIdx(practiceStepIdx + 1);
      return;
    }
    if (batchIdx < batches.length - 1) {
      setBatchIdx(batchIdx + 1);
      setStudyIdx(0);
      setPracticeStepIdx(0);
      setPhase("study");
      return;
    }
    if (onNextStage) {
      onNextStage();
    }
  }

  async function handleOptionTap(option: string, el: HTMLButtonElement) {
    if (!currentSingle || feedback) return;
    let isCorrect = false;
    if (currentSingle.type === "choice") {
      isCorrect = option === currentSingle.answer;
    } else {
      const accepted = [currentSingle.answer, ...currentSingle.accepted];
      isCorrect = accepted.some((a) => a.trim().toLowerCase() === option.trim().toLowerCase());
    }
    const res = await onAnswer(
      {
        question_id: currentSingle.id,
        kind: currentSingle.kind,
        answer: option,
        is_correct: isCorrect,
      },
      el,
    );
    setFeedback({ chosen: option, correct: isCorrect, delta: res.points_delta });
    if (!isCorrect) {
      setShowAnswer(false);
      setShakeKey((k) => k + 1);
    }
  }

  async function handleMatchRightTap(rightText: string, el: HTMLButtonElement) {
    if (!currentStep || currentStep.kind !== "match_group" || !selectedLeftId) return;
    const mItem = currentStep.items.find((m) => m.id === selectedLeftId);
    if (!mItem) return;
    const isCorrect = rightText === mItem.right;
    const res = await onAnswer(
      {
        question_id: mItem.id,
        kind: "match",
        answer: rightText,
        is_correct: isCorrect,
      },
      el,
    );
    if (isCorrect) {
      setMatchedInGroup((prev) => ({ ...prev, [mItem.id]: true }));
      setMatchFeedback({
        correct: true,
        message: `${mItem.left} = ${mItem.right}${mItem.explanation ? `. ${mItem.explanation}` : ""}`,
        delta: res.points_delta,
      });
      setSelectedLeftId(null);
    } else {
      setShakeKey((k) => k + 1);
      setMatchFeedback({
        correct: false,
        message: "Not a match — try another pair.",
        delta: 0,
      });
    }
  }

  if (batches.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E2E7F3] bg-white p-7 text-sm text-[#5B6785]">
        No 1-mark questions available in this lesson yet.
      </div>
    );
  }

  const totalAnswered = allItems.filter((it) => practiceState.answers?.[it.id]?.correct).length;

  // STEP A: Read & Remember 5
  if (phase === "study") {
    const item = currentBatch[studyIdx] || currentBatch[0];
    if (!item) return null;
    const reads = readCounts[item.id] || 0;
    const isLastInBatch = studyIdx >= currentBatch.length - 1;
    const batchPct = Math.round(((studyIdx + 1) / currentBatch.length) * 100);

    const primaryLabel =
      reads === 0
        ? "Read again (1/3)"
        : reads === 1
          ? "Read again (2/3)"
          : isLastInBatch
            ? `Practice these ${currentBatch.length} →`
            : "Next";

    return (
      <div className="mx-auto max-w-3xl space-y-4">
        {/* Thin progress + subtle shortcut */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#5B6785]">
            <span className="font-semibold">
              Batch {batchIdx + 1} of {batches.length} · {studyIdx + 1} of {currentBatch.length}
            </span>
            <button
              type="button"
              onClick={() => {
                resetPracticeTransient();
                setBatchIdx(firstUnansweredBatch);
                setPracticeStepIdx(0);
                setPhase("practice");
              }}
              className="cursor-pointer font-semibold text-[#5B6785] underline-offset-2 hover:text-[#4F46E5] hover:underline"
            >
              Practice remaining ({allItems.length - totalAnswered})
            </button>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E7F3]">
            <div
              className="h-full rounded-full bg-[#4F46E5] transition-all"
              style={{ width: `${batchPct}%` }}
            />
          </div>
        </div>

        {/* Clean Single Study Card */}
        <div className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <h3 className="text-xl font-bold leading-snug text-[#1E2A4A]">
              {item.studyPrompt}
            </h3>
            <SpeakButton
              speechId={`1m-study-${item.id}`}
              text={`${item.studyPrompt}. ${item.studyAnswer}`}
              label="Listen"
            />
          </div>

          {item.type === "choice" && item.items.length > 0 && (
            <ul className="space-y-1.5 rounded-xl bg-[#F7F8FC] p-4 text-sm text-[#1E2A4A]">
              {item.items.map((st, idx) => (
                <li key={idx}>{st}</li>
              ))}
            </ul>
          )}

          <p className="rounded-xl bg-[#F7F8FC] p-4 text-base leading-relaxed text-[#475569]">
            {item.studyAnswer}
          </p>

          <div className="flex items-center justify-between border-t border-[#E2E7F3] pt-4">
            <button
              type="button"
              disabled={batchIdx === 0 && studyIdx === 0}
              onClick={() => {
                if (studyIdx > 0) {
                  setStudyIdx(studyIdx - 1);
                } else if (batchIdx > 0) {
                  const prevBatch = batches[batchIdx - 1];
                  setBatchIdx(batchIdx - 1);
                  setStudyIdx(Math.max(0, prevBatch.length - 1));
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E7F3] bg-white px-4 py-2.5 text-sm font-semibold text-[#5B6785] disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                if (reads < 2) {
                  setReadCounts((prev) => ({
                    ...prev,
                    [item.id]: reads + 1,
                  }));
                  return;
                }
                setReadCounts((prev) => ({ ...prev, [item.id]: 3 }));
                if (!isLastInBatch) {
                  setStudyIdx(studyIdx + 1);
                } else {
                  if (!studiedFirst) {
                    await onMarkStudied();
                  }
                  resetPracticeTransient();
                  setPracticeStepIdx(0);
                  setPhase("practice");
                }
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA]"
            >
              <span>{primaryLabel}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // STEP B: Immediate Recall on the batch (no loud mode banners)
  const completedInBatch =
    currentStep?.kind === "single"
      ? practiceStepIdx + 1
      : currentBatch.length;
  const practicePct = Math.round((completedInBatch / Math.max(1, currentBatch.length)) * 100);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Quiet progress indicator + subtle Review studied link */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-[#5B6785]">
          <span className="font-semibold">
            {currentStep?.kind === "single"
              ? `Question ${practiceStepIdx + 1} of ${currentBatch.length} · Batch ${batchIdx + 1} of ${batches.length}`
              : `Batch ${batchIdx + 1} of ${batches.length} · ${
                  currentStep?.kind === "match_group" ? currentStep.items.length : currentBatch.length
                } pairs`}
          </span>
          <button
            type="button"
            onClick={() => {
              resetPracticeTransient();
              setStudyIdx(0);
              setPhase("study");
            }}
            className="cursor-pointer font-semibold text-[#5B6785] underline-offset-2 hover:text-[#4F46E5] hover:underline"
          >
            Review studied
          </button>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E7F3]">
          <div
            className="h-full rounded-full bg-[#4F46E5] transition-all"
            style={{ width: `${practicePct}%` }}
          />
        </div>
      </div>

      {/* Single Question (MCQ / Statement / Fill — no mode banner) */}
      {currentSingle && (
        <WrongShake shakeKey={shakeKey}>
          <CorrectPopCard
            popping={Boolean(feedback?.correct)}
            className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-xl font-bold leading-snug text-[#1E2A4A]">
                {currentSingle.question}
              </h3>
              <SpeakButton
                speechId={`1m-p-${currentSingle.id}`}
                text={`${currentSingle.question} ${
                  currentSingle.type === "choice" ? currentSingle.items.join(" ") : ""
                }`}
                label="Listen"
              />
            </div>

            {currentSingle.type === "choice" && currentSingle.items.length > 0 && (
              <ul className="space-y-1.5 rounded-xl bg-[#F7F8FC] p-4 text-sm text-[#1E2A4A]">
                {currentSingle.items.map((st, idx) => (
                  <li key={idx}>{st}</li>
                ))}
              </ul>
            )}

            <div className="grid grid-cols-2 gap-3">
              {displayedOptions.map((opt) => {
                const isRightOpt =
                  currentSingle.type === "choice"
                    ? opt === currentSingle.answer
                    : opt.trim().toLowerCase() === currentSingle.answer.trim().toLowerCase();
                const isChosen = feedback?.chosen === opt;
                const revealRight = Boolean(feedback && (feedback.correct || showAnswer));

                let cls = "border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A] hover:border-[#4F46E5]";
                if (feedback) {
                  if (revealRight && isRightOpt) {
                    cls = "border-[#16A34A] bg-[#F0FDF4] text-[#16A34A] ring-2 ring-[#16A34A]/20";
                  } else if (isChosen && !feedback.correct) {
                    cls = "border-[#E5484D] bg-[#FEF2F2] text-[#E5484D]";
                  }
                }

                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={Boolean(feedback)}
                    onClick={(e) => void handleOptionTap(opt, e.currentTarget)}
                    className={`flex min-h-14 cursor-pointer items-center justify-between rounded-xl border p-4 text-left text-sm font-semibold transition-colors ${cls}`}
                  >
                    <span>{opt}</span>
                    {revealRight && isRightOpt && <DrawTick className="h-5 w-5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {feedback && (
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  feedback.correct
                    ? "border-[#BBF7D0] bg-[#F0FDF4]"
                    : showAnswer
                      ? "border-[#E2E7F3] bg-[#F7F8FC]"
                      : "border-[#FECACA] bg-[#FEF2F2]"
                }`}
              >
                {feedback.correct ? (
                  <>
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-[#16A34A]">
                        Correct! {feedback.delta > 0 ? `+${feedback.delta} pts` : ""}
                      </p>
                      {currentSingle.explanation && (
                        <SpeakButton
                          speechId={`1m-exp-${currentSingle.id}`}
                          text={currentSingle.explanation}
                          label="explanation"
                          compact
                        />
                      )}
                    </div>
                    {currentSingle.explanation && (
                      <p className="text-sm text-[#1E2A4A]">{currentSingle.explanation}</p>
                    )}
                    <button
                      type="button"
                      onClick={advanceAfterPracticeStep}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-2 text-sm font-semibold text-white"
                    >
                      <span>
                        {practiceStepIdx < practiceSteps.length - 1
                          ? "Next →"
                          : batchIdx < batches.length - 1
                            ? `Next Batch (${batchIdx + 2}/${batches.length}) →`
                            : onNextStage
                              ? "Continue to 2 Marks →"
                              : "Finish →"}
                      </span>
                    </button>
                  </>
                ) : !showAnswer ? (
                  <>
                    <p className="text-sm font-bold text-[#E5484D]">
                      Not quite — take another look and try again.
                    </p>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setFeedback(null);
                          setRetrySeed((s) => s + 1);
                        }}
                        className="cursor-pointer rounded-xl bg-[#4F46E5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4338CA]"
                      >
                        Try again (+5)
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAnswer(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E7F3] bg-white px-4 py-2 text-sm font-semibold text-[#5B6785] hover:text-[#1E2A4A]"
                      >
                        <Eye className="h-4 w-4" />
                        <span>Show answer</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold text-[#1E2A4A]">
                      Answer: <span className="text-[#16A34A]">{currentSingle.answer}</span>
                    </p>
                    {currentSingle.explanation && (
                      <p className="text-sm text-[#475569]">{currentSingle.explanation}</p>
                    )}
                    <button
                      type="button"
                      onClick={advanceAfterPracticeStep}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-2 text-sm font-semibold text-white"
                    >
                      <span>
                        {practiceStepIdx < practiceSteps.length - 1
                          ? "Next →"
                          : batchIdx < batches.length - 1
                            ? `Next Batch (${batchIdx + 2}/${batches.length}) →`
                            : onNextStage
                              ? "Continue to 2 Marks →"
                              : "Finish →"}
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}
          </CorrectPopCard>
        </WrongShake>
      )}

      {/* Match Group (clean left/right cards without mode banner) */}
      {currentStep?.kind === "match_group" && (() => {
        const items = currentStep.items;
        const allResolved = items.every(
          (m) => matchedInGroup[m.id] || revealedMatchPairs[m.id],
        );

        return (
          <WrongShake shakeKey={shakeKey}>
            <div className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-[#5B6785]">
                  Tap an item on the left, then tap its match on the right
                </p>
                <span className="text-xs font-bold text-[#16A34A]">
                  {items.filter((m) => matchedInGroup[m.id] || revealedMatchPairs[m.id]).length}/
                  {items.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-2.5">
                  {items.map((m) => {
                    const done = Boolean(matchedInGroup[m.id] || revealedMatchPairs[m.id]);
                    const selected = selectedLeftId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={done}
                        onClick={() => {
                          setSelectedLeftId(m.id);
                          setMatchFeedback(null);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-xl border p-4 text-left text-sm font-semibold transition-colors ${
                          done
                            ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                            : selected
                              ? "border-[#4F46E5] bg-[#EEF0FA] text-[#4F46E5] ring-2 ring-[#4F46E5]/20"
                              : "border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A] hover:border-[#4F46E5]"
                        }`}
                      >
                        <span>{m.left}</span>
                        {done && <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2.5">
                  {shuffledGroupRights.map((r) => {
                    const alreadyUsed = items.some(
                      (m) => (matchedInGroup[m.id] || revealedMatchPairs[m.id]) && m.right === r.right,
                    );
                    return (
                      <button
                        key={r.id}
                        type="button"
                        disabled={alreadyUsed || !selectedLeftId}
                        onClick={(e) => void handleMatchRightTap(r.right, e.currentTarget)}
                        className={`w-full cursor-pointer rounded-xl border p-4 text-left text-sm font-semibold transition-colors ${
                          alreadyUsed
                            ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                            : selectedLeftId
                              ? "border-[#E2E7F3] bg-white text-[#1E2A4A] hover:border-[#4F46E5] hover:bg-[#EEF0FA]"
                              : "border-[#E2E7F3] bg-[#F7F8FC] text-[#5B6785]"
                        }`}
                      >
                        {r.right}
                      </button>
                    );
                  })}
                </div>
              </div>

              {matchFeedback && (
                <div
                  className={`flex items-center justify-between gap-3 rounded-xl border p-4 text-sm font-semibold ${
                    matchFeedback.correct
                      ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                      : "border-[#FECACA] bg-[#FEF2F2] text-[#E5484D]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {matchFeedback.correct ? <DrawTick /> : <Sparkles className="h-4 w-4 shrink-0" />}
                    <span>
                      {matchFeedback.message}{" "}
                      {matchFeedback.delta > 0 ? `(+${matchFeedback.delta} pts)` : ""}
                    </span>
                  </div>
                  {!matchFeedback.correct && selectedLeftId && (
                    <button
                      type="button"
                      onClick={() => {
                        const mItem = items.find((m) => m.id === selectedLeftId);
                        if (!mItem) return;
                        setRevealedMatchPairs((prev) => ({ ...prev, [mItem.id]: true }));
                        setSelectedLeftId(null);
                        setMatchFeedback({
                          correct: true,
                          message: `${mItem.left} = ${mItem.right}`,
                          delta: 0,
                        });
                      }}
                      className="shrink-0 cursor-pointer rounded-lg border border-[#E2E7F3] bg-white px-3 py-1.5 text-xs font-semibold text-[#5B6785]"
                    >
                      Show answer
                    </button>
                  )}
                </div>
              )}

              {allResolved && (
                <div className="flex justify-end border-t border-[#E2E7F3] pt-4">
                  <button
                    type="button"
                    onClick={advanceAfterPracticeStep}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA]"
                  >
                    <span>
                      {batchIdx < batches.length - 1
                        ? `Next Batch (${batchIdx + 2}/${batches.length})`
                        : onNextStage
                          ? "Continue to 2 Marks"
                          : "Done"}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </WrongShake>
        );
      })()}
    </div>
  );
}

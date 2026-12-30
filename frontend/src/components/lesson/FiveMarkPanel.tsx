"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, Lightbulb, ListOrdered } from "lucide-react";
import { CorrectPopCard, DrawTick, WrongShake } from "@/components/animations/feedback";
import { SpeakButton } from "@/components/ui/speak-button";
import { shuffleOptions } from "@/lib/utils";
import type { FiveMarkState, LessonWritten } from "@/lib/api";

interface FiveMarkPanelProps {
  questions: LessonWritten[];
  fiveMarkState: FiveMarkState;
  onStep: (
    payload: {
      question_id: string;
      step: "studied" | "match" | "choose" | "arrange";
      is_correct: boolean;
    },
    el?: HTMLElement | null,
  ) => Promise<{ points_delta: number }>;
  onNextStage?: () => void;
}

function splitPoint(text: string): { head: string; body: string } {
  const idx = text.indexOf(":");
  if (idx > 0 && idx < 65) {
    return { head: text.slice(0, idx).trim(), body: text.slice(idx + 1).trim() };
  }
  return { head: text.slice(0, 32), body: text };
}

type FiveMarkStep = "points" | "match" | "choose" | "arrange";

export function FiveMarkPanel({
  questions,
  fiveMarkState,
  onStep,
  onNextStage,
}: FiveMarkPanelProps) {
  const [qIdx, setQIdx] = React.useState(0);
  const [subMode, setSubMode] = React.useState<FiveMarkStep>("points");

  const safeIdx = Math.min(qIdx, Math.max(0, questions.length - 1));
  const current = questions[safeIdx];
  const qid = current ? current.id || `5m-${safeIdx}` : "";
  const points = React.useMemo(() => current?.points || [], [current]);

  // Match state
  const pairs = React.useMemo(
    () => points.map((pt) => ({ id: pt.id, ...splitPoint(pt.text) })),
    [points],
  );
  const shuffledBodies = React.useMemo(() => shuffleOptions(pairs, 1), [pairs]);
  const [selHeadId, setSelHeadId] = React.useState<string | null>(null);
  const [matchedIds, setMatchedIds] = React.useState<Set<string>>(new Set());
  const [matchMsg, setMatchMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [matchShake, setMatchShake] = React.useState(0);

  // Choose state (Point Check)
  const chooseOptions = React.useMemo(() => {
    if (!current || points.length === 0) return null;
    const rightPt = points[0];
    const distractors = questions
      .filter((_, idx) => idx !== safeIdx)
      .flatMap((q) => q.points || [])
      .slice(0, 3);
    const all = [rightPt, ...distractors].sort((a, b) => a.text.localeCompare(b.text));
    return { rightId: rightPt.id, rightText: rightPt.text, options: all };
  }, [current, points, questions, safeIdx]);

  const [chosenOptId, setChosenOptId] = React.useState<string | null>(null);
  const [chooseRetrySeed, setChooseRetrySeed] = React.useState(0);
  const [chooseResult, setChooseResult] = React.useState<{ ok: boolean; delta: number } | null>(
    null,
  );
  const [showChooseAnswer, setShowChooseAnswer] = React.useState(false);
  const [chooseShake, setChooseShake] = React.useState(0);

  const displayedFiveMarkChoose = React.useMemo(
    () => (chooseOptions ? shuffleOptions(chooseOptions.options, chooseRetrySeed) : []),
    [chooseOptions, chooseRetrySeed],
  );

  // Arrange state (hide numbered points list and arrange shuffled points)
  const shuffledPoints = React.useMemo(() => shuffleOptions(points, 1), [points]);
  const [arrangePicks, setArrangePicks] = React.useState<string[]>([]);
  const [arrangeResult, setArrangeResult] = React.useState<{ ok: boolean; delta: number } | null>(
    null,
  );
  const [arrangeShake, setArrangeShake] = React.useState(0);

  React.useEffect(() => {
    setSubMode("points");
    setSelHeadId(null);
    setMatchedIds(new Set());
    setMatchMsg(null);
    setChosenOptId(null);
    setChooseRetrySeed(0);
    setChooseResult(null);
    setShowChooseAnswer(false);
    setArrangePicks([]);
    setArrangeResult(null);
  }, [safeIdx]);

  if (!current) return null;

  const isLastQ = safeIdx >= questions.length - 1;
  const stepNum =
    subMode === "points" ? 1 : subMode === "match" ? 2 : subMode === "choose" ? 3 : 4;
  const stepLabel =
    subMode === "points"
      ? "Points & Trick"
      : subMode === "match"
        ? "Match Heads"
        : subMode === "choose"
          ? "Point Check"
          : "Arrange";

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {/* Compact Question selector + quiet step progress */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E7F3] bg-white px-5 py-3.5">
        <div className="flex items-center gap-2">
          {questions.map((q, idx) => {
            const id = q.id || `5m-${idx}`;
            const allDone =
              fiveMarkState.match_done.includes(id) &&
              fiveMarkState.choose_done.includes(id) &&
              fiveMarkState.arrange_done.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => setQIdx(idx)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                  idx === safeIdx
                    ? "bg-[#4F46E5] text-white"
                    : allDone
                      ? "bg-[#DCFCE7] text-[#16A34A]"
                      : "bg-[#F7F8FC] text-[#5B6785] hover:bg-[#EEF0FA]"
                }`}
              >
                <span>Q{idx + 1}</span>
                {allDone && idx !== safeIdx && <CheckCircle2 className="h-3 w-3" />}
              </button>
            );
          })}
        </div>

        <span className="text-xs font-semibold text-[#5B6785]">
          Step {stepNum} of 4 · {stepLabel}
        </span>
      </div>

      {/* Header Question */}
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#E2E7F3] bg-white px-6 py-4">
        <h3 className="text-lg font-bold text-[#1E2A4A]">{current.q}</h3>
        <SpeakButton speechId={`5m-q-${qid}`} text={current.q} label="question" compact />
      </div>

      {/* 1. POINTS & MEMORY TRICK */}
      {subMode === "points" && (
        <div className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4">
          <ol className="space-y-3">
            {points.map((pt, idx) => (
              <li
                key={pt.id}
                className="flex items-start justify-between gap-3 rounded-xl bg-[#F7F8FC] p-4 text-sm leading-relaxed text-[#1E2A4A]"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#4F46E5] text-xs font-bold text-white">
                    {idx + 1}
                  </span>
                  <span>{pt.text}</span>
                </div>
                <SpeakButton
                  speechId={`5m-pt-${pt.id}`}
                  text={pt.text}
                  label={`point ${idx + 1}`}
                  compact
                />
              </li>
            ))}
          </ol>

          {current.memory_trick && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm text-[#78350F]">
              <div className="flex items-start gap-2.5">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
                <div>
                  <span className="font-bold">Memory Trick: </span>
                  {current.memory_trick}
                </div>
              </div>
              <SpeakButton
                speechId={`5m-trick-${qid}`}
                text={current.memory_trick}
                label="memory trick"
                compact
              />
            </div>
          )}

          <div className="flex justify-end border-t border-[#E2E7F3] pt-4">
            <button
              type="button"
              onClick={async () => {
                await onStep({ question_id: qid, step: "studied", is_correct: true });
                setSubMode("match");
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA]"
            >
              <span>Match Heads</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 2. MATCH HEADS */}
      {subMode === "match" && (
        <WrongShake shakeKey={matchShake}>
          <div className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#5B6785]">
                Tap a heading on the left, then tap its point on the right ({matchedIds.size}/
                {pairs.length})
              </p>
              <button
                type="button"
                onClick={() => setSubMode("points")}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#5B6785] hover:text-[#4F46E5]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>View points</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-5">
              <div className="space-y-2">
                {pairs.map((p) => {
                  const done = matchedIds.has(p.id);
                  const active = selHeadId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={done}
                      onClick={() => setSelHeadId(p.id)}
                      className={`w-full cursor-pointer rounded-xl border p-3.5 text-left text-sm font-bold ${
                        done
                          ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                          : active
                            ? "border-[#4F46E5] bg-[#EEF0FA] text-[#4F46E5]"
                            : "border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A]"
                      }`}
                    >
                      {p.head}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-2">
                {shuffledBodies.map((p) => {
                  const done = matchedIds.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={done || !selHeadId}
                      onClick={async (e) => {
                        if (!selHeadId) return;
                        if (selHeadId === p.id) {
                          const next = new Set(matchedIds);
                          next.add(p.id);
                          setMatchedIds(next);
                          setSelHeadId(null);
                          if (next.size === pairs.length) {
                            const res = await onStep(
                              { question_id: qid, step: "match", is_correct: true },
                              e.currentTarget,
                            );
                            setMatchMsg({
                              ok: true,
                              text: `All ${pairs.length} points matched! ${
                                res.points_delta > 0 ? `+${res.points_delta} pts` : ""
                              }`,
                            });
                          } else {
                            setMatchMsg({ ok: true, text: `Matched: ${p.head}` });
                          }
                        } else {
                          setMatchShake((k) => k + 1);
                          await onStep({ question_id: qid, step: "match", is_correct: false });
                          setMatchMsg({
                            ok: false,
                            text: "Not a match — check the heading and try again.",
                          });
                        }
                      }}
                      className={`w-full cursor-pointer rounded-xl border p-3.5 text-left text-sm ${
                        done
                          ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                          : selHeadId
                            ? "border-[#E2E7F3] bg-white text-[#1E2A4A] hover:border-[#4F46E5]"
                            : "border-[#E2E7F3] bg-[#F7F8FC] text-[#5B6785]"
                      }`}
                    >
                      {p.body}
                    </button>
                  );
                })}
              </div>
            </div>

            {matchMsg && (
              <div
                className={`flex items-center justify-between rounded-xl border p-3.5 text-sm font-semibold ${
                  matchMsg.ok
                    ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                    : "border-[#FECACA] bg-[#FEF2F2] text-[#E5484D]"
                }`}
              >
                <span>{matchMsg.text}</span>
                {matchedIds.size === pairs.length && (
                  <button
                    type="button"
                    onClick={() => setSubMode("choose")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    <span>Point Check</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </WrongShake>
      )}

      {/* 3. POINT CHECK (Wrong-answer hides right option until Show answer) */}
      {subMode === "choose" && chooseOptions && (
        <WrongShake shakeKey={chooseShake}>
          <CorrectPopCard
            popping={Boolean(chooseResult?.ok)}
            className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-[#1E2A4A]">
                Which key point belongs directly to this answer?
              </p>
              <button
                type="button"
                onClick={() => setSubMode("points")}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#5B6785] hover:text-[#4F46E5]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>View points</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {displayedFiveMarkChoose.map((opt) => {
                const isRight = opt.id === chooseOptions.rightId;
                const isPicked = chosenOptId === opt.id;
                const revealRight = Boolean(chooseResult && (chooseResult.ok || showChooseAnswer));

                let cls = "border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A] hover:border-[#4F46E5]";
                if (chooseResult) {
                  if (revealRight && isRight) {
                    cls = "border-[#16A34A] bg-[#F0FDF4] text-[#16A34A]";
                  } else if (isPicked && !chooseResult.ok) {
                    cls = "border-[#E5484D] bg-[#FEF2F2] text-[#E5484D]";
                  }
                }
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(chooseResult)}
                    onClick={async (e) => {
                      const ok = opt.id === chooseOptions.rightId;
                      setChosenOptId(opt.id);
                      const res = await onStep(
                        { question_id: qid, step: "choose", is_correct: ok },
                        e.currentTarget,
                      );
                      setChooseResult({ ok, delta: res.points_delta });
                      if (!ok) {
                        setShowChooseAnswer(false);
                        setChooseShake((k) => k + 1);
                      }
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border p-4 text-left text-sm font-medium ${cls}`}
                  >
                    <span>{opt.text}</span>
                    {revealRight && isRight && <DrawTick className="h-5 w-5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {chooseResult && (
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  chooseResult.ok
                    ? "border-[#BBF7D0] bg-[#F0FDF4]"
                    : showChooseAnswer
                      ? "border-[#E2E7F3] bg-[#F7F8FC]"
                      : "border-[#FECACA] bg-[#FEF2F2]"
                }`}
              >
                {chooseResult.ok ? (
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#16A34A]">
                      Correct! {chooseResult.delta > 0 ? `+${chooseResult.delta} pts` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubMode("arrange")}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white"
                    >
                      <span>Arrange 5 Points</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : !showChooseAnswer ? (
                  <>
                    <p className="text-sm font-bold text-[#E5484D]">
                      Not quite — recall the key points and try again.
                    </p>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setChosenOptId(null);
                          setChooseResult(null);
                          setChooseRetrySeed((s) => s + 1);
                        }}
                        className="cursor-pointer rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white"
                      >
                        Try again (+5)
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowChooseAnswer(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E7F3] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#5B6785]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Show answer</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#16A34A]">
                      The highlighted green point belongs to this answer.
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubMode("arrange")}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white"
                    >
                      <span>Arrange 5 Points</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </CorrectPopCard>
        </WrongShake>
      )}

      {/* 4. ARRANGE 5 POINTS (Numbered list hidden during game) */}
      {subMode === "arrange" && (
        <WrongShake shakeKey={arrangeShake}>
          <CorrectPopCard
            popping={Boolean(arrangeResult?.ok)}
            className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#1E2A4A]">
                <ListOrdered className="h-4 w-4 text-[#4F46E5]" />
                <span>Tap all {points.length} points in order (1 to {points.length})</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSubMode("points")}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#5B6785] hover:text-[#4F46E5]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>View points</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setArrangePicks([]);
                    setArrangeResult(null);
                  }}
                  className="cursor-pointer rounded-lg border border-[#E2E7F3] px-3 py-1 text-xs font-semibold text-[#5B6785]"
                >
                  Reset
                </button>
              </div>
            </div>

            {arrangePicks.length > 0 && (
              <div className="space-y-1.5 rounded-xl bg-[#F7F8FC] p-3">
                {arrangePicks.map((pid, idx) => {
                  const pt = points.find((x) => x.id === pid);
                  return (
                    <button
                      key={pid}
                      type="button"
                      disabled={Boolean(arrangeResult)}
                      onClick={() => setArrangePicks((prev) => prev.filter((id) => id !== pid))}
                      className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg border border-[#4F46E5]/30 bg-white p-2.5 text-left text-sm"
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#4F46E5] text-xs font-bold text-white">
                        {idx + 1}
                      </span>
                      <span>{pt?.text}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-2">
              {shuffledPoints
                .filter((pt) => !arrangePicks.includes(pt.id))
                .map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    disabled={Boolean(arrangeResult)}
                    onClick={() => setArrangePicks((prev) => [...prev, pt.id])}
                    className="w-full cursor-pointer rounded-xl border border-[#E2E7F3] bg-white p-3.5 text-left text-sm text-[#1E2A4A] hover:border-[#4F46E5] hover:bg-[#F7F8FC]"
                  >
                    {pt.text}
                  </button>
                ))}
            </div>

            {points.length > 0 && arrangePicks.length === points.length && !arrangeResult && (
              <button
                type="button"
                onClick={async (e) => {
                  const ok = points.every((pt, idx) => arrangePicks[idx] === pt.id);
                  const res = await onStep(
                    { question_id: qid, step: "arrange", is_correct: ok },
                    e.currentTarget,
                  );
                  setArrangeResult({ ok, delta: res.points_delta });
                  if (!ok) setArrangeShake((k) => k + 1);
                }}
                className="cursor-pointer rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white"
              >
                Check Order
              </button>
            )}

            {arrangeResult && (
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  arrangeResult.ok
                    ? "border-[#BBF7D0] bg-[#F0FDF4]"
                    : "border-[#FECACA] bg-[#FEF2F2]"
                }`}
              >
                <div className="flex items-center justify-between gap-3 font-bold">
                  <div className="flex items-center gap-2">
                    {arrangeResult.ok ? (
                      <>
                        <DrawTick />
                        <span className="text-[#16A34A]">
                          Perfect order!{" "}
                          {arrangeResult.delta > 0 ? `+${arrangeResult.delta} pts` : ""}
                        </span>
                      </>
                    ) : (
                      <span className="text-[#E5484D]">
                        Not quite in order — try again or view points.
                      </span>
                    )}
                  </div>
                  {arrangeResult.ok && (!isLastQ || onNextStage) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!isLastQ) setQIdx(safeIdx + 1);
                        else onNextStage?.();
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white"
                    >
                      <span>{!isLastQ ? "Next Question" : "Continue to Timeline"}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {!arrangeResult.ok && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setArrangePicks([]);
                        setArrangeResult(null);
                      }}
                      className="cursor-pointer rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white"
                    >
                      Try again (+5)
                    </button>
                    {(!isLastQ || onNextStage) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!isLastQ) setQIdx(safeIdx + 1);
                          else onNextStage?.();
                        }}
                        className="cursor-pointer rounded-lg border border-[#E2E7F3] bg-white px-4 py-1.5 text-xs font-semibold text-[#5B6785]"
                      >
                        {!isLastQ ? "Next Question →" : "Continue to Timeline →"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </CorrectPopCard>
        </WrongShake>
      )}
    </div>
  );
}

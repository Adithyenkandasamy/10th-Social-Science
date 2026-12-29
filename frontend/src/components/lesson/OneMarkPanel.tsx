"use client";

import * as React from "react";
import { ArrowRight, BookOpenCheck, CheckCircle2, Sparkles } from "lucide-react";
import { CorrectPopCard, DrawTick, WrongShake } from "@/components/animations/feedback";
import { SpeakButton } from "@/components/ui/speak-button";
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
    payload: { question_id: string; kind: "mcq" | "fill" | "stmt" | "match"; answer: string; is_correct: boolean },
    triggerEl?: HTMLElement | null,
  ) => Promise<{ points_delta: number }>;
}

type OneMarkMode = "study" | "choose" | "fill" | "match";

export function OneMarkPanel({
  mcq,
  fill,
  statements,
  match,
  studiedFirst,
  practiceState,
  onMarkStudied,
  onAnswer,
}: OneMarkPanelProps) {
  const [mode, setMode] = React.useState<OneMarkMode>(studiedFirst ? "choose" : "study");

  // Choose items = MCQ + Statements
  const chooseItems = React.useMemo(
    () => [
      ...mcq.map((m, i) => ({
        id: m.id || `mcq-${i}`,
        kind: "mcq" as const,
        q: m.q,
        items: [] as string[],
        options: m.options,
        answer: m.answer,
        explanation: m.explanation || "",
      })),
      ...statements.map((s, i) => ({
        id: s.id || `stmt-${i}`,
        kind: "stmt" as const,
        q: s.q,
        items: s.items,
        options: s.options,
        answer: s.answer,
        explanation: s.explanation || "",
      })),
    ],
    [mcq, statements],
  );

  const [chooseIdx, setChooseIdx] = React.useState(0);
  const [chooseFeedback, setChooseFeedback] = React.useState<{
    chosen: string;
    correct: boolean;
    delta: number;
  } | null>(null);
  const [chooseShake, setChooseShake] = React.useState(0);

  // Fill items
  const [fillIdx, setFillIdx] = React.useState(0);
  const [fillFeedback, setFillFeedback] = React.useState<{
    chosen: string;
    correct: boolean;
    delta: number;
  } | null>(null);
  const [fillShake, setFillShake] = React.useState(0);

  // Match items (tap left, then tap right)
  const [selectedLeftId, setSelectedLeftId] = React.useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = React.useState<Record<string, boolean>>({});
  const [matchFeedback, setMatchFeedback] = React.useState<{
    correct: boolean;
    message: string;
    delta: number;
  } | null>(null);
  const [matchShake, setMatchShake] = React.useState(0);

  const shuffledRights = React.useMemo(() => {
    const rights = match.map((m, i) => ({ id: m.id || `match-${i}`, right: m.right }));
    return [...rights].sort((a, b) => a.right.localeCompare(b.right));
  }, [match]);

  const currentChoose = chooseItems[chooseIdx];
  const currentFill = fill[fillIdx];

  async function handleChooseTap(option: string, el: HTMLButtonElement) {
    if (!currentChoose || chooseFeedback) return;
    const isCorrect = option === currentChoose.answer;
    const res = await onAnswer(
      {
        question_id: currentChoose.id,
        kind: currentChoose.kind,
        answer: option,
        is_correct: isCorrect,
      },
      el,
    );
    setChooseFeedback({ chosen: option, correct: isCorrect, delta: res.points_delta });
    if (!isCorrect) setChooseShake((k) => k + 1);
  }

  async function handleFillTap(option: string, el: HTMLButtonElement) {
    if (!currentFill || fillFeedback) return;
    const fillId = currentFill.id || `fill-${fillIdx}`;
    const accepted = [currentFill.answer, ...(currentFill.accepted || [])];
    const isCorrect = accepted.some((a) => a.trim().toLowerCase() === option.trim().toLowerCase());
    const res = await onAnswer(
      {
        question_id: fillId,
        kind: "fill",
        answer: option,
        is_correct: isCorrect,
      },
      el,
    );
    setFillFeedback({ chosen: option, correct: isCorrect, delta: res.points_delta });
    if (!isCorrect) setFillShake((k) => k + 1);
  }

  async function handleMatchRightTap(rightText: string, el: HTMLButtonElement) {
    if (!selectedLeftId) return;
    const mIdx = match.findIndex((m, i) => (m.id || `match-${i}`) === selectedLeftId);
    const mItem = match[mIdx];
    if (!mItem) return;
    const isCorrect = rightText === mItem.right;
    const res = await onAnswer(
      {
        question_id: selectedLeftId,
        kind: "match",
        answer: rightText,
        is_correct: isCorrect,
      },
      el,
    );
    if (isCorrect) {
      setMatchedPairs((prev) => ({ ...prev, [selectedLeftId]: true }));
      setMatchFeedback({
        correct: true,
        message: `${mItem.left} = ${mItem.right}. ${mItem.explanation || ""}`,
        delta: res.points_delta,
      });
      setSelectedLeftId(null);
    } else {
      setMatchShake((k) => k + 1);
      setMatchFeedback({
        correct: false,
        message: `Not "${rightText}". ${mItem.left} matches "${mItem.right}".`,
        delta: 0,
      });
    }
  }

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex items-center justify-between rounded-2xl border border-[#E2E7F3] bg-white p-4">
        <div className="flex items-center gap-2">
          {(
            [
              { id: "study", label: "1. Study Answers First" },
              { id: "choose", label: `2. Choose (${chooseItems.length})` },
              { id: "fill", label: `3. Fill (${fill.length})` },
              { id: "match", label: `4. Match (${match.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMode(t.id)}
              className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                mode === t.id
                  ? "bg-[#4F46E5] text-white"
                  : "bg-[#F7F8FC] text-[#1E2A4A] hover:bg-[#EEF0FA]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <span className="text-xs font-semibold text-[#5B6785]">
          Answered:{" "}
          {Object.values(practiceState.answers || {}).filter((a) => a.correct).length}/
          {chooseItems.length + fill.length + match.length}
        </span>
      </div>

      {/* MODE 1: Study answers first (NO animation on reading text) */}
      {mode === "study" && (
        <div className="space-y-5">
          <div className="flex items-center justify-between rounded-2xl border border-[#E2E7F3] bg-white p-6">
            <div className="flex items-center gap-3">
              <BookOpenCheck className="h-6 w-6 text-[#4F46E5]" />
              <div>
                <h2 className="text-lg font-bold text-[#1E2A4A]">
                  Read all 1-mark answers before practicing
                </h2>
                <p className="text-sm text-[#5B6785]">
                  Get familiar with every question and answer, then tap Ready to Practice.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await onMarkStudied();
                setMode("choose");
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA]"
            >
              <span>Ready to Practice</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {chooseItems.map((c, idx) => (
              <div key={c.id} className="rounded-2xl border border-[#E2E7F3] bg-white p-5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold uppercase text-[#4F46E5]">
                    Choose · Q{idx + 1}
                  </span>
                  <SpeakButton
                    speechId={`1m-study-${c.id}`}
                    text={`${c.q} Answer: ${c.answer}`}
                    label="answer"
                    compact
                  />
                </div>
                <p className="text-sm font-bold text-[#1E2A4A]">{c.q}</p>
                {c.items.length > 0 && (
                  <ul className="space-y-0.5 text-xs text-[#5B6785]">
                    {c.items.map((it, k) => (
                      <li key={k}>{it}</li>
                    ))}
                  </ul>
                )}
                <p className="rounded-lg bg-[#F0FDF4] px-3 py-1.5 text-sm font-bold text-[#16A34A]">
                  Answer: {c.answer}
                </p>
              </div>
            ))}

            {fill.map((f, idx) => (
              <div
                key={f.id || idx}
                className="rounded-2xl border border-[#E2E7F3] bg-white p-5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold uppercase text-[#0F766E]">
                    Fill · Q{idx + 1}
                  </span>
                  <SpeakButton
                    speechId={`1m-fstudy-${f.id || idx}`}
                    text={`${f.q} Answer: ${f.answer}`}
                    label="fill answer"
                    compact
                  />
                </div>
                <p className="text-sm font-bold text-[#1E2A4A]">{f.q}</p>
                <p className="rounded-lg bg-[#F0FDF4] px-3 py-1.5 text-sm font-bold text-[#16A34A]">
                  Answer: {f.answer}
                </p>
              </div>
            ))}

            {match.map((m, idx) => (
              <div
                key={m.id || idx}
                className="rounded-2xl border border-[#E2E7F3] bg-white p-5 space-y-1.5"
              >
                <span className="text-xs font-bold uppercase text-[#B45309]">
                  Match · Pair {idx + 1}
                </span>
                <p className="text-sm font-bold text-[#1E2A4A]">
                  {m.left} <span className="text-[#4F46E5]">→</span>{" "}
                  <span className="text-[#16A34A]">{m.right}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODE 2: Choose (MCQ + Statements) */}
      {mode === "choose" && currentChoose && (
        <WrongShake shakeKey={chooseShake}>
          <CorrectPopCard
            popping={Boolean(chooseFeedback?.correct)}
            className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#4F46E5]">
                Choose · Question {chooseIdx + 1} of {chooseItems.length}
              </span>
              <SpeakButton
                speechId={`1m-c-${currentChoose.id}`}
                text={`${currentChoose.q} ${currentChoose.items.join(" ")}`}
                label="question"
              />
            </div>

            <h3 className="text-xl font-bold text-[#1E2A4A]">{currentChoose.q}</h3>

            {currentChoose.items.length > 0 && (
              <ul className="space-y-1.5 rounded-xl bg-[#F7F8FC] p-4 text-sm text-[#1E2A4A]">
                {currentChoose.items.map((st, idx) => (
                  <li key={idx}>{st}</li>
                ))}
              </ul>
            )}

            <div className="grid grid-cols-2 gap-3">
              {currentChoose.options.map((opt) => {
                const isRightOpt = opt === currentChoose.answer;
                const isChosen = chooseFeedback?.chosen === opt;
                let cls = "border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A] hover:border-[#4F46E5]";
                if (chooseFeedback) {
                  if (isRightOpt) {
                    cls = "border-[#16A34A] bg-[#F0FDF4] text-[#16A34A] ring-2 ring-[#16A34A]/20";
                  } else if (isChosen) {
                    cls = "border-[#E5484D] bg-[#FEF2F2] text-[#E5484D]";
                  }
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={Boolean(chooseFeedback)}
                    onClick={(e) => void handleChooseTap(opt, e.currentTarget)}
                    className={`flex min-h-14 cursor-pointer items-center justify-between rounded-xl border p-4 text-left text-sm font-semibold transition-colors ${cls}`}
                  >
                    <span>{opt}</span>
                    {chooseFeedback && isRightOpt && <DrawTick className="h-5 w-5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {chooseFeedback && (
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  chooseFeedback.correct
                    ? "border-[#BBF7D0] bg-[#F0FDF4]"
                    : "border-[#FECACA] bg-[#FEF2F2]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <p
                    className={`text-sm font-bold ${
                      chooseFeedback.correct ? "text-[#16A34A]" : "text-[#E5484D]"
                    }`}
                  >
                    {chooseFeedback.correct
                      ? `Correct! ${chooseFeedback.delta > 0 ? `+${chooseFeedback.delta} pts` : ""}`
                      : `Not quite — right answer: ${currentChoose.answer}`}
                  </p>
                  <SpeakButton
                    speechId={`1m-cexp-${currentChoose.id}`}
                    text={currentChoose.explanation || currentChoose.answer}
                    label="explanation"
                    compact
                  />
                </div>
                {currentChoose.explanation && (
                  <p className="text-sm text-[#1E2A4A]">{currentChoose.explanation}</p>
                )}
                <div className="flex gap-2">
                  {!chooseFeedback.correct && (
                    <button
                      type="button"
                      onClick={() => setChooseFeedback(null)}
                      className="cursor-pointer rounded-xl border border-[#E2E7F3] bg-white px-4 py-2 text-sm font-semibold text-[#1E2A4A]"
                    >
                      Try again (+5)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setChooseFeedback(null);
                      if (chooseIdx < chooseItems.length - 1) {
                        setChooseIdx(chooseIdx + 1);
                      } else {
                        setMode("fill");
                      }
                    }}
                    className="cursor-pointer rounded-xl bg-[#4F46E5] px-5 py-2 text-sm font-semibold text-white"
                  >
                    {chooseIdx < chooseItems.length - 1 ? "Next Question →" : "Go to Fill →"}
                  </button>
                </div>
              </div>
            )}
          </CorrectPopCard>
        </WrongShake>
      )}

      {/* MODE 3: Fill by tapping options */}
      {mode === "fill" && currentFill && (
        <WrongShake shakeKey={fillShake}>
          <CorrectPopCard
            popping={Boolean(fillFeedback?.correct)}
            className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
                Fill in the Blank · {fillIdx + 1} of {fill.length}
              </span>
              <SpeakButton
                speechId={`1m-f-${currentFill.id || fillIdx}`}
                text={currentFill.q}
                label="question"
              />
            </div>

            <h3 className="text-xl font-bold text-[#1E2A4A]">{currentFill.q}</h3>

            <div className="grid grid-cols-2 gap-3">
              {(currentFill.options || [currentFill.answer]).map((opt) => {
                const isRight = opt.toLowerCase() === currentFill.answer.toLowerCase();
                const isChosen = fillFeedback?.chosen === opt;
                let cls = "border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A] hover:border-[#4F46E5]";
                if (fillFeedback) {
                  if (isRight) {
                    cls = "border-[#16A34A] bg-[#F0FDF4] text-[#16A34A] ring-2 ring-[#16A34A]/20";
                  } else if (isChosen) {
                    cls = "border-[#E5484D] bg-[#FEF2F2] text-[#E5484D]";
                  }
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={Boolean(fillFeedback)}
                    onClick={(e) => void handleFillTap(opt, e.currentTarget)}
                    className={`flex min-h-14 cursor-pointer items-center justify-between rounded-xl border p-4 text-left text-sm font-semibold ${cls}`}
                  >
                    <span>{opt}</span>
                    {fillFeedback && isRight && <DrawTick className="h-5 w-5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {fillFeedback && (
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  fillFeedback.correct
                    ? "border-[#BBF7D0] bg-[#F0FDF4]"
                    : "border-[#FECACA] bg-[#FEF2F2]"
                }`}
              >
                <p
                  className={`text-sm font-bold ${
                    fillFeedback.correct ? "text-[#16A34A]" : "text-[#E5484D]"
                  }`}
                >
                  {fillFeedback.correct
                    ? `Correct! ${fillFeedback.delta > 0 ? `+${fillFeedback.delta} pts` : ""}`
                    : `Right answer: ${currentFill.answer}`}
                </p>
                {currentFill.explanation && (
                  <p className="text-sm text-[#1E2A4A]">{currentFill.explanation}</p>
                )}
                <div className="flex gap-2">
                  {!fillFeedback.correct && (
                    <button
                      type="button"
                      onClick={() => setFillFeedback(null)}
                      className="cursor-pointer rounded-xl border border-[#E2E7F3] bg-white px-4 py-2 text-sm font-semibold"
                    >
                      Try again (+5)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setFillFeedback(null);
                      if (fillIdx < fill.length - 1) {
                        setFillIdx(fillIdx + 1);
                      } else {
                        setMode("match");
                      }
                    }}
                    className="cursor-pointer rounded-xl bg-[#4F46E5] px-5 py-2 text-sm font-semibold text-white"
                  >
                    {fillIdx < fill.length - 1 ? "Next Blank →" : "Go to Match →"}
                  </button>
                </div>
              </div>
            )}
          </CorrectPopCard>
        </WrongShake>
      )}

      {/* MODE 4: Tap-to-Match */}
      {mode === "match" && (
        <WrongShake shakeKey={matchShake}>
          <div className="rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                  Match by Tapping
                </span>
                <h3 className="mt-1 text-lg font-bold text-[#1E2A4A]">
                  Tap one item on the left, then tap its match on the right
                </h3>
              </div>
              <span className="text-sm font-bold text-[#16A34A]">
                {Object.keys(matchedPairs).length}/{match.length} matched
              </span>
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2.5">
                {match.map((m, idx) => {
                  const mid = m.id || `match-${idx}`;
                  const done = Boolean(matchedPairs[mid]) || Boolean(practiceState.answers[mid]?.correct);
                  const selected = selectedLeftId === mid;
                  return (
                    <button
                      key={mid}
                      type="button"
                      disabled={done}
                      onClick={() => {
                        setSelectedLeftId(mid);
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
                {shuffledRights.map((r) => {
                  const alreadyUsed = match.some((m, i) => {
                    const mid = m.id || `match-${i}`;
                    const done = Boolean(matchedPairs[mid]) || Boolean(practiceState.answers[mid]?.correct);
                    return done && m.right === r.right;
                  });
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
                className={`flex items-center gap-2 rounded-xl border p-4 text-sm font-semibold ${
                  matchFeedback.correct
                    ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                    : "border-[#FECACA] bg-[#FEF2F2] text-[#E5484D]"
                }`}
              >
                {matchFeedback.correct ? <DrawTick /> : <Sparkles className="h-4 w-4 shrink-0" />}
                <span>
                  {matchFeedback.message}{" "}
                  {matchFeedback.delta > 0 ? `(+${matchFeedback.delta} pts)` : ""}
                </span>
              </div>
            )}
          </div>
        </WrongShake>
      )}
    </div>
  );
}

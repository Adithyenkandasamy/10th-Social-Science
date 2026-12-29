"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, Bookmark, CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SpeakButton } from "@/components/ui/speak-button";
import type {
  LessonFill,
  LessonMatch,
  LessonMcq,
  LessonStatement,
  PracticeAnswerEntry,
  PracticeItemUpdatePayload,
  PracticeState,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface PracticeTabProps {
  mcq: LessonMcq[];
  fill: LessonFill[];
  statements: LessonStatement[];
  match: LessonMatch[];
  initialPracticeState?: PracticeState;
  initialAnsweredKeysToday?: string[];
  focusQuestionId?: string | null;
  onPracticeAnswerById: (payload: {
    question_id: string;
    kind: "mcq" | "fill" | "stmt" | "match";
    answer: string;
    is_correct: boolean;
    need_again?: boolean;
    activity_key?: string;
  }) => Promise<void>;
  onToggleNeedAgain: (itemId: string, needAgain: boolean) => Promise<void>;
  onLegacyPracticeUpdate: (payload: {
    practice_items?: PracticeItemUpdatePayload[];
    match_checked?: boolean;
    activity_keys: string[];
    activity_correct: boolean[];
  }) => Promise<void>;
}

function normalizeAnswer(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")
    .replace(/\s+/g, " ");
}

export function isFillAnswerMatch(
  userInput: string,
  item: Pick<LessonFill, "answer" | "accepted">,
): boolean {
  const input = normalizeAnswer(userInput);
  if (!input) return false;
  const acceptedList = [item.answer, ...(item.accepted ?? [])];
  return acceptedList.some((candidate) => {
    const normalized = normalizeAnswer(candidate);
    return Boolean(normalized) && input === normalized;
  });
}

interface UnifiedQuestion {
  id: string;
  kind: "mcq" | "fill" | "stmt" | "match";
  typeLabel: string;
  prompt: string;
  subItems?: string[];
  options: string[];
  answer: string;
  explanation?: string;
  note?: string;
}

function toIndexRecord(source?: Record<string, string>): Record<number, string> {
  const out: Record<number, string> = {};
  if (!source) return out;
  for (const [k, v] of Object.entries(source)) {
    const idx = Number(k);
    if (Number.isInteger(idx) && idx >= 0 && typeof v === "string") {
      out[idx] = v;
    }
  }
  return out;
}

function toFillInputs(source?: PracticeState["fill"]): Record<number, string> {
  const out: Record<number, string> = {};
  if (!source) return out;
  for (const [k, v] of Object.entries(source)) {
    const idx = Number(k);
    if (Number.isInteger(idx) && idx >= 0 && typeof v?.text === "string") {
      out[idx] = v.text;
    }
  }
  return out;
}

function toFillChecked(source?: PracticeState["fill"]): Record<number, boolean> {
  const out: Record<number, boolean> = {};
  if (!source) return out;
  for (const [k, v] of Object.entries(source)) {
    const idx = Number(k);
    if (Number.isInteger(idx) && idx >= 0 && v?.checked) {
      out[idx] = true;
    }
  }
  return out;
}

export function PracticeTab({
  mcq,
  fill,
  statements,
  match,
  initialPracticeState,
  initialAnsweredKeysToday = [],
  focusQuestionId,
  onPracticeAnswerById,
  onToggleNeedAgain,
  onLegacyPracticeUpdate,
}: PracticeTabProps) {
  const supportsSingleQuestionMode =
    fill.length === 0 || fill.every((f) => Array.isArray(f.options) && f.options.length > 0);

  const rightOptions = React.useMemo(
    () => [...match.map((m) => m.right)].sort((a, b) => a.localeCompare(b)),
    [match],
  );

  const questions = React.useMemo<UnifiedQuestion[]>(() => {
    const list: UnifiedQuestion[] = [];
    mcq.forEach((item, i) => {
      list.push({
        id: item.id || `mcq-${i}`,
        kind: "mcq",
        typeLabel: "Choose the correct answer",
        prompt: item.q,
        options: item.options,
        answer: item.answer,
        explanation: item.explanation,
      });
    });
    fill.forEach((item, i) => {
      list.push({
        id: item.id || `fill-${i}`,
        kind: "fill",
        typeLabel: "Fill in the blank",
        prompt: item.q,
        options: item.options || [],
        answer: item.answer,
        explanation: item.explanation,
      });
    });
    statements.forEach((item, i) => {
      list.push({
        id: item.id || `stmt-${i}`,
        kind: "stmt",
        typeLabel: "Choose the correct statement",
        prompt: item.q,
        subItems: item.items,
        options: item.options,
        answer: item.answer,
        explanation: item.explanation,
        note: item.note,
      });
    });
    match.forEach((item, i) => {
      list.push({
        id: item.id || `match-${i}`,
        kind: "match",
        typeLabel: "Match the following",
        prompt: `Match: ${item.left}`,
        options: rightOptions,
        answer: item.right,
        explanation: item.explanation,
      });
    });
    return list;
  }, [mcq, fill, statements, match, rightOptions]);

  const [index, setIndex] = React.useState(0);
  const [answersById, setAnswersById] = React.useState<Record<string, PracticeAnswerEntry>>(
    () => initialPracticeState?.answers || {},
  );
  const [retryingIds, setRetryingIds] = React.useState<Record<string, boolean>>({});
  const [needAgainSet, setNeedAgainSet] = React.useState<Set<string>>(
    () => new Set(initialPracticeState?.need_again || []),
  );
  const [recordedQuestions, setRecordedQuestions] = React.useState<Set<string>>(
    () => new Set(initialAnsweredKeysToday),
  );

  // Sync when focusQuestionId changes (e.g. jump from Revision list)
  React.useEffect(() => {
    if (!focusQuestionId) return;
    const found = questions.findIndex((q) => q.id === focusQuestionId);
    if (found >= 0) {
      setIndex(found);
      setRetryingIds((prev) => ({ ...prev, [focusQuestionId]: false }));
    }
  }, [focusQuestionId, questions]);

  React.useEffect(() => {
    if (initialPracticeState?.answers) {
      setAnswersById(initialPracticeState.answers);
    }
    if (initialPracticeState?.need_again) {
      setNeedAgainSet(new Set(initialPracticeState.need_again));
    }
  }, [initialPracticeState]);

  // Legacy states for Lessons 02-10
  const [mcqAnswers, setMcqAnswers] = React.useState<Record<number, string>>(() =>
    toIndexRecord(initialPracticeState?.mcq),
  );
  const [fillInputs, setFillInputs] = React.useState<Record<number, string>>(() =>
    toFillInputs(initialPracticeState?.fill),
  );
  const [fillChecked, setFillChecked] = React.useState<Record<number, boolean>>(() =>
    toFillChecked(initialPracticeState?.fill),
  );
  const [stmtAnswers, setStmtAnswers] = React.useState<Record<number, string>>(() =>
    toIndexRecord(initialPracticeState?.stmt),
  );
  const [matchSelected, setMatchSelected] = React.useState<Record<number, string>>(() =>
    toIndexRecord(initialPracticeState?.match),
  );
  const [matchChecked, setMatchChecked] = React.useState<boolean>(() =>
    Boolean(initialPracticeState?.match_checked),
  );

  if (supportsSingleQuestionMode && questions.length > 0) {
    const current = questions[index];
    const savedEntry = answersById[current.id];
    const isRetrying = Boolean(retryingIds[current.id]);
    const pickedOption = !isRetrying ? savedEntry?.answer : undefined;
    const isCorrect = pickedOption === current.answer;
    const isNeedAgain = needAgainSet.has(current.id);
    const answeredCount = questions.filter((q) => Boolean(answersById[q.id])).length;

    async function handlePickOption(opt: string) {
      const ok = opt === current.answer;
      setRetryingIds((prev) => ({ ...prev, [current.id]: false }));
      setAnswersById((prev) => ({
        ...prev,
        [current.id]: {
          answer: opt,
          correct: ok,
          attempts: (prev[current.id]?.attempts || 0) + 1,
        },
      }));

      const alreadyToday = recordedQuestions.has(current.id);
      const nextRecorded = new Set(recordedQuestions);
      nextRecorded.add(current.id);
      setRecordedQuestions(nextRecorded);

      await onPracticeAnswerById({
        question_id: current.id,
        kind: current.kind,
        answer: opt,
        is_correct: ok,
        activity_key: alreadyToday ? undefined : current.id,
      });
    }

    async function handleToggleFlag() {
      const nextFlag = !isNeedAgain;
      const nextSet = new Set(needAgainSet);
      if (nextFlag) nextSet.add(current.id);
      else nextSet.delete(current.id);
      setNeedAgainSet(nextSet);
      await onToggleNeedAgain(current.id, nextFlag);
    }

    return (
      <div className="space-y-5">
        {/* Progress & quick jump strip */}
        <Card>
          <CardContent className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold">
                Question {index + 1} of {questions.length}
              </span>
              <span className="text-muted-foreground tabular-nums">
                {answeredCount} / {questions.length} answered
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {questions.map((q, i) => {
                const entry = answersById[q.id];
                const flagged = needAgainSet.has(q.id);
                const active = i === index;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setIndex(i)}
                    className={cn(
                      "h-8 min-w-8 rounded-lg border px-2 text-xs font-semibold transition-colors cursor-pointer",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : flagged
                          ? "border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          : entry?.correct
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : entry
                              ? "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
                              : "border-border bg-background text-muted-foreground hover:bg-muted/60",
                    )}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Single-question card */}
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge>{current.typeLabel}</Badge>
              <SpeakButton
                speechId={`${current.id}-question`}
                text={
                  current.subItems?.length
                    ? `${current.prompt}. ${current.subItems.join(" ")}`
                    : current.prompt
                }
                label="Listen"
              />
            </div>
            <CardTitle className="whitespace-pre-line text-lg font-semibold leading-snug sm:text-xl">
              {index + 1}. {current.prompt}
            </CardTitle>
            {current.subItems && current.subItems.length > 0 && (
              <ul className="space-y-1.5 rounded-xl border border-border bg-background/60 p-3.5 text-sm text-foreground">
                {current.subItems.map((line, lineIdx) => (
                  <li key={`${current.id}-sub-${lineIdx}`} className="flex items-start justify-between gap-2">
                    <span>{line}</span>
                    <SpeakButton
                      speechId={`${current.id}-sub-${lineIdx}`}
                      text={line}
                      label={`statement ${lineIdx + 1}`}
                      compact
                    />
                  </li>
                ))}
              </ul>
            )}
          </CardHeader>

          <CardContent className="space-y-5">
            {/* Large mobile-friendly tap options with separate Listen button */}
            <div className="space-y-2.5">
              {current.options.map((opt, optIdx) => {
                const selected = pickedOption === opt;
                const showAsRight = Boolean(pickedOption) && opt === current.answer;
                const showAsWrong = selected && opt !== current.answer;
                return (
                  <div key={opt} className="flex items-stretch gap-2">
                    <button
                      type="button"
                      disabled={Boolean(pickedOption)}
                      onClick={() => void handlePickOption(opt)}
                      className={cn(
                        "flex min-h-[52px] flex-1 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-[15px] font-medium transition-colors",
                        !pickedOption ? "cursor-pointer hover:bg-muted/60" : "cursor-default",
                        showAsRight
                          ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                          : showAsWrong
                            ? "border-red-500 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200"
                            : "border-border bg-background text-foreground",
                      )}
                    >
                      <span>{opt}</span>
                      {showAsRight && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />}
                      {showAsWrong && <XCircle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />}
                    </button>
                    <SpeakButton
                      speechId={`${current.id}-opt-${optIdx}`}
                      text={opt}
                      label={`option ${optIdx + 1}`}
                      compact
                      className="self-center shrink-0"
                    />
                  </div>
                );
              })}
            </div>

            {/* Feedback: Correct answer + short explanation + Try again / Need again / Next */}
            {pickedOption && (
              <div className="space-y-4 rounded-2xl border border-border bg-muted/40 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <p
                      className={cn(
                        "flex items-center gap-1.5 text-sm font-semibold",
                        isCorrect
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400",
                      )}
                    >
                      {isCorrect ? (
                        <>
                          <CheckCircle2 className="h-4 w-4" /> Correct!
                        </>
                      ) : (
                        <>
                          <XCircle className="h-4 w-4" /> Correct answer: {current.answer}
                        </>
                      )}
                    </p>
                    {current.explanation && (
                      <p className="text-sm leading-relaxed text-foreground">
                        {current.explanation}
                      </p>
                    )}
                    {current.note && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {current.note}
                      </p>
                    )}
                  </div>
                  <SpeakButton
                    speechId={`${current.id}-explanation`}
                    text={`Correct answer: ${current.answer}. ${current.explanation || ""}`}
                    label="Listen"
                    compact
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setRetryingIds((prev) => ({ ...prev, [current.id]: true }))
                      }
                    >
                      <RotateCcw className="h-4 w-4" />
                      Try again
                    </Button>
                    <Button
                      type="button"
                      variant={isNeedAgain ? "default" : "outline"}
                      size="sm"
                      onClick={() => void handleToggleFlag()}
                    >
                      <Bookmark className="h-4 w-4" />
                      {isNeedAgain ? "Need again (Saved)" : "Need again"}
                    </Button>
                  </div>

                  {index < questions.length - 1 && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
                    >
                      Next
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-border pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={index === 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                <ArrowLeft className="h-4 w-4" />
                Previous
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={index >= questions.length - 1}
                onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
              >
                Skip / Next
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Legacy Practice view preserved untouched for Lessons 02-10
  async function saveSingleLegacyItem(
    key: string,
    isCorrect: boolean,
    item: PracticeItemUpdatePayload,
  ) {
    const alreadyRecorded = recordedQuestions.has(key);
    const nextRecorded = new Set(recordedQuestions);
    nextRecorded.add(key);
    setRecordedQuestions(nextRecorded);

    await onLegacyPracticeUpdate({
      practice_items: [item],
      activity_keys: alreadyRecorded ? [] : [key],
      activity_correct: alreadyRecorded ? [] : [isCorrect],
    });
  }

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="text-xl font-bold">I. Choose the correct answer</h2>
        {mcq.map((item, i) => {
          const picked = mcqAnswers[i];
          const isCorrect = picked === item.answer;
          return (
            <Card key={i}>
              <CardHeader className="flex-row items-start justify-between gap-2">
                <CardTitle className="text-base font-semibold">
                  {i + 1}. {item.q}
                </CardTitle>
                <SpeakButton speechId={`legacy-mcq-${i}`} text={item.q} compact />
              </CardHeader>
              <CardContent className="space-y-2.5">
                <div className="grid gap-2 sm:grid-cols-2">
                  {item.options.map((opt) => {
                    const selected = picked === opt;
                    const rightOpt = picked && opt === item.answer;
                    const wrongPicked = selected && opt !== item.answer;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setMcqAnswers((prev) => ({ ...prev, [i]: opt }));
                          void saveSingleLegacyItem(`mcq-${i}`, opt === item.answer, {
                            kind: "mcq",
                            index: i,
                            answer: opt,
                            checked: true,
                          });
                        }}
                        className={cn(
                          "rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors cursor-pointer",
                          rightOpt
                            ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : wrongPicked
                              ? "border-red-500 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200"
                              : "border-border bg-background hover:bg-muted/60",
                        )}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {picked && (
                  <p
                    className={cn(
                      "flex items-center gap-1.5 text-sm font-medium",
                      isCorrect
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400",
                    )}
                  >
                    {isCorrect ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" /> Correct!
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4" /> Answer: {item.answer}
                      </>
                    )}
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold">II. Fill in the blanks</h2>
        <Card>
          <CardContent className="space-y-5 p-6">
            {fill.map((item, i) => {
              const checked = fillChecked[i];
              const value = fillInputs[i] || "";
              const isCorrect = checked && isFillAnswerMatch(value, item);
              return (
                <div key={i} className="space-y-2 border-b border-border pb-4 last:border-0 last:pb-0">
                  <p className="text-[15px] font-medium">
                    {i + 1}. {item.q}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={value}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setFillInputs((prev) => ({ ...prev, [i]: nextVal }));
                        if (fillChecked[i]) {
                          setFillChecked((prev) => ({ ...prev, [i]: false }));
                        }
                      }}
                      onBlur={(e) => {
                        const trimmed = e.target.value.trim();
                        if (!fillChecked[i] && trimmed.length > 0) {
                          void onLegacyPracticeUpdate({
                            practice_items: [
                              { kind: "fill", index: i, answer: e.target.value, checked: false },
                            ],
                            activity_keys: [],
                            activity_correct: [],
                          });
                        }
                      }}
                      placeholder="Type your answer"
                      className="max-w-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setFillChecked((prev) => ({ ...prev, [i]: true }));
                        const ok = isFillAnswerMatch(value, item);
                        void saveSingleLegacyItem(`fill-${i}`, ok, {
                          kind: "fill",
                          index: i,
                          answer: value,
                          checked: true,
                        });
                      }}
                    >
                      Check
                    </Button>
                  </div>
                  {checked && (
                    <p
                      className={cn(
                        "text-sm font-medium",
                        isCorrect
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400",
                      )}
                    >
                      {isCorrect ? "Correct!" : `Textbook answer: ${item.answer}`}
                    </p>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold">III. Choose the correct statement</h2>
        {statements.map((item, i) => {
          const picked = stmtAnswers[i];
          const isCorrect = picked === item.answer;
          return (
            <Card key={i}>
              <CardHeader>
                <div className="space-y-2">
                  <CardTitle className="whitespace-pre-line text-base font-semibold">
                    {i + 1}. {item.q}
                  </CardTitle>
                  {item.items.length > 0 && (
                    <ul className="space-y-1 text-sm text-muted-foreground">
                      {item.items.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="grid gap-2 sm:grid-cols-2">
                  {item.options.map((opt) => {
                    const rightOpt = picked && opt === item.answer;
                    const wrongPicked = picked === opt && opt !== item.answer;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setStmtAnswers((prev) => ({ ...prev, [i]: opt }));
                          void saveSingleLegacyItem(`stmt-${i}`, opt === item.answer, {
                            kind: "stmt",
                            index: i,
                            answer: opt,
                            checked: true,
                          });
                        }}
                        className={cn(
                          "rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors cursor-pointer",
                          rightOpt
                            ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : wrongPicked
                              ? "border-red-500 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200"
                              : "border-border bg-background hover:bg-muted/60",
                        )}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {picked && (
                  <>
                    <p
                      className={cn(
                        "text-sm font-medium",
                        isCorrect
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400",
                      )}
                    >
                      {isCorrect ? "Correct!" : `Answer: ${item.answer}`}
                    </p>
                    {item.note && (
                      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                        {item.note}
                      </p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold">IV. Match the following</h2>
        <Card>
          <CardContent className="space-y-4 p-6">
            {match.map((pair, i) => {
              const selected = matchSelected[i] || "";
              const isCorrect = matchChecked && selected === pair.right;
              return (
                <div
                  key={pair.left}
                  className="grid items-center gap-3 border-b border-border pb-3 last:border-0 last:pb-0 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <span className="font-medium text-foreground">
                    {i + 1}. {pair.left}
                  </span>
                  <select
                    aria-label={`Match for ${pair.left}`}
                    value={selected}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMatchSelected((prev) => ({ ...prev, [i]: val }));
                      void onLegacyPracticeUpdate({
                        practice_items: [
                          { kind: "match", index: i, answer: val, checked: matchChecked },
                        ],
                        activity_keys: [],
                        activity_correct: [],
                      });
                    }}
                    className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="">Choose match…</option>
                    {rightOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  {matchChecked && (
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        isCorrect
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400",
                      )}
                    >
                      {isCorrect ? "Correct" : `→ ${pair.right}`}
                    </span>
                  )}
                </div>
              );
            })}
            <Button
              onClick={async () => {
                setMatchChecked(true);
                const nextRecorded = new Set(recordedQuestions);
                const newKeys: string[] = [];
                const newFlags: boolean[] = [];
                const items: PracticeItemUpdatePayload[] = [];
                match.forEach((pair, i) => {
                  const chosen = matchSelected[i] || "";
                  items.push({ kind: "match", index: i, answer: chosen, checked: true });
                  const key = `match-${i}`;
                  if (!nextRecorded.has(key)) {
                    nextRecorded.add(key);
                    newKeys.push(key);
                    newFlags.push(chosen === pair.right);
                  }
                });
                setRecordedQuestions(nextRecorded);
                await onLegacyPracticeUpdate({
                  practice_items: items,
                  match_checked: true,
                  activity_keys: newKeys,
                  activity_correct: newFlags,
                });
              }}
            >
              Check matches
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

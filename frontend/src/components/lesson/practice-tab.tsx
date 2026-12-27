"use client";

import * as React from "react";
import { CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type {
  LessonFill,
  LessonMatch,
  LessonMcq,
  LessonStatement,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface PracticeTabProps {
  mcq: LessonMcq[];
  fill: LessonFill[];
  statements: LessonStatement[];
  match: LessonMatch[];
  initialAnsweredKeysToday?: string[];
  onPracticeScore: (
    itemKeys: string[],
    itemCorrect: boolean[],
    practicePct: number,
  ) => Promise<void>;
}

function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function PracticeTab({
  mcq,
  fill,
  statements,
  match,
  initialAnsweredKeysToday = [],
  onPracticeScore,
}: PracticeTabProps) {
  const [mcqAnswers, setMcqAnswers] = React.useState<Record<number, string>>({});
  const [fillInputs, setFillInputs] = React.useState<Record<number, string>>({});
  const [fillChecked, setFillChecked] = React.useState<Record<number, boolean>>({});
  const [stmtAnswers, setStmtAnswers] = React.useState<Record<number, string>>({});
  const [matchSelected, setMatchSelected] = React.useState<Record<number, string>>({});
  const [matchChecked, setMatchChecked] = React.useState(false);

  const [recordedQuestions, setRecordedQuestions] = React.useState<Set<string>>(
    () => new Set(initialAnsweredKeysToday),
  );

  const rightOptions = React.useMemo(
    () => [...match.map((m) => m.right)].sort((a, b) => a.localeCompare(b)),
    [match],
  );

  const totalExercises = mcq.length + fill.length + statements.length + match.length;

  async function trackNewAttempt(key: string, isCorrect: boolean) {
    const alreadyRecorded = recordedQuestions.has(key);
    const nextRecorded = new Set(recordedQuestions);
    nextRecorded.add(key);
    setRecordedQuestions(nextRecorded);

    const pct = Math.min(100, Math.round((nextRecorded.size / Math.max(1, totalExercises)) * 100));
    await onPracticeScore(alreadyRecorded ? [] : [key], alreadyRecorded ? [] : [isCorrect], pct);
  }

  return (
    <div className="space-y-8">
      {/* I. Multiple Choice */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">I. Choose the correct answer</h2>
        {mcq.map((item, i) => {
          const picked = mcqAnswers[i];
          const isCorrect = picked === item.answer;
          return (
            <Card key={i}>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <CardTitle className="text-base font-semibold">
                  {i + 1}. {item.q}
                </CardTitle>
                <Badge>p.{item.page}</Badge>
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
                          const next = { ...mcqAnswers, [i]: opt };
                          setMcqAnswers(next);
                          void trackNewAttempt(`mcq-${i}`, opt === item.answer);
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

      {/* II. Fill in the blanks */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">II. Fill in the blanks</h2>
        <Card>
          <CardContent className="space-y-5 p-6">
            {fill.map((item, i) => {
              const checked = fillChecked[i];
              const isCorrect =
                checked && normalizeAnswer(fillInputs[i] || "") === normalizeAnswer(item.answer);
              return (
                <div key={i} className="space-y-2 border-b border-border pb-4 last:border-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[15px] font-medium">
                      {i + 1}. {item.q}
                    </p>
                    <Badge>p.{item.page}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={fillInputs[i] || ""}
                      onChange={(e) => setFillInputs((prev) => ({ ...prev, [i]: e.target.value }))}
                      placeholder="Type your answer"
                      className="max-w-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const next = { ...fillChecked, [i]: true };
                        setFillChecked(next);
                        const ok =
                          normalizeAnswer(fillInputs[i] || "") === normalizeAnswer(item.answer);
                        void trackNewAttempt(`fill-${i}`, ok);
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

      {/* III. Choose the correct statement */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">III. Choose the correct statement</h2>
        {statements.map((item, i) => {
          const picked = stmtAnswers[i];
          const isCorrect = picked === item.answer;
          return (
            <Card key={i}>
              <CardHeader className="flex-row items-start justify-between gap-3">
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
                <div className="flex items-center gap-2">
                  {item.check && (
                    <Badge className="gap-1 border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300">
                      <HelpCircle className="h-3 w-3" />
                      Verify key
                    </Badge>
                  )}
                  <Badge>p.{item.page}</Badge>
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
                          const next = { ...stmtAnswers, [i]: opt };
                          setStmtAnswers(next);
                          void trackNewAttempt(`stmt-${i}`, opt === item.answer);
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

      {/* IV. Match the following */}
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
                    onChange={(e) =>
                      setMatchSelected((prev) => ({ ...prev, [i]: e.target.value }))
                    }
                    className="h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="">Choose match…</option>
                    {rightOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  {matchChecked ? (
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
                  ) : (
                    <Badge>p.{pair.page}</Badge>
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
                match.forEach((pair, i) => {
                  const key = `match-${i}`;
                  if (!nextRecorded.has(key)) {
                    nextRecorded.add(key);
                    newKeys.push(key);
                    newFlags.push(matchSelected[i] === pair.right);
                  }
                });
                setRecordedQuestions(nextRecorded);
                const pct = Math.min(
                  100,
                  Math.round((nextRecorded.size / Math.max(1, totalExercises)) * 100),
                );
                await onPracticeScore(newKeys, newFlags, pct);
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

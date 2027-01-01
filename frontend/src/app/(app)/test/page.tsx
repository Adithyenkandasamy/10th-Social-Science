"use client";

import * as React from "react";
import { Award, CheckCircle2, ClipboardCheck, Shuffle } from "lucide-react";
import { CorrectPopCard, DrawTick, WrongShake } from "@/components/animations/feedback";
import { useAuth } from "@/components/auth-context";
import {
  fetchTestOptions,
  startRandomTest,
  submitRandomTest,
  type TestOptions,
  type TestPaper,
  type TestSubmitResult,
} from "@/lib/api";
import { shuffleOptions } from "@/lib/utils";

const KIND_LABELS: Record<string, string> = {
  mcq: "Choose (MCQ)",
  fill: "Fill in the Blank",
  stmt: "Statements",
  match: "Match",
  timeline: "Timeline Dates",
};

export default function TestPage() {
  const { points, setPointsDirect, awardPointsAnimation } = useAuth();
  const [options, setOptions] = React.useState<TestOptions | null>(null);
  const [subject, setSubject] = React.useState("");
  const [selectedLessons, setSelectedLessons] = React.useState<number[]>([]);
  const [selectedKinds, setSelectedKinds] = React.useState<string[]>([]);
  const [questionCount, setQuestionCount] = React.useState<number>(10);

  const [paper, setPaper] = React.useState<TestPaper | null>(null);
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [result, setResult] = React.useState<TestSubmitResult | null>(null);
  const [loadingPaper, setLoadingPaper] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [testError, setTestError] = React.useState<string | null>(null);
  const [retakeSeed, setRetakeSeed] = React.useState(0);
  const [shakeKey, setShakeKey] = React.useState(0);
  const submitBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const paperRef = React.useRef<TestPaper | null>(null);
  const resultActiveRef = React.useRef(false);
  const priorWrongIdsRef = React.useRef<Set<string>>(new Set());
  const alreadyAwardedIdsRef = React.useRef<Set<string>>(new Set());

  const generateTest = React.useCallback(
    async (subj: string, lessons: number[], kinds: string[], count: number) => {
      setLoadingPaper(true);
      setTestError(null);
      resultActiveRef.current = false;
      setResult(null);
      setAnswers({});
      setRetakeSeed(0);
      priorWrongIdsRef.current = new Set();
      alreadyAwardedIdsRef.current = new Set();
      try {
        const res = await startRandomTest({
          subject: subj,
          lesson_numbers: lessons,
          kinds,
          count,
        });
        paperRef.current = res;
        setPaper(res);
      } catch (err) {
        paperRef.current = null;
        setPaper(null);
        setTestError(err instanceof Error ? err.message : "Could not load test questions.");
      } finally {
        setLoadingPaper(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    let initSubj = "";
    let initLesson = 0;
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const s = sp.get("subject")?.trim().toLowerCase() || "";
      const l = Number(sp.get("lesson"));
      if (s) initSubj = s;
      if (Number.isFinite(l) && l >= 1) initLesson = l;
    }

    if (initSubj === "all") {
      setSubject("all");
      setSelectedLessons([]);
    } else if (initSubj) {
      setSubject(initSubj);
      setSelectedLessons(initLesson >= 1 ? [initLesson] : []);
    }

    fetchTestOptions()
      .then((opts) => {
        setOptions(opts);
        if (initSubj === "all") {
          void generateTest("all", [], [], 10);
        } else if (initSubj && initLesson >= 1) {
          void generateTest(initSubj, [initLesson], [], 10);
        }
      })
      .catch((err) => {
        setTestError(err instanceof Error ? err.message : "Could not load test options.");
      });
  }, [generateTest]);

  const activeSubjectOpt = React.useMemo(
    () => options?.subjects.find((s) => s.slug === subject) || null,
    [options, subject],
  );

  function clearStalePaper() {
    paperRef.current = null;
    resultActiveRef.current = false;
    setPaper(null);
    setResult(null);
    setAnswers({});
    setTestError(null);
    setRetakeSeed(0);
    priorWrongIdsRef.current = new Set();
    alreadyAwardedIdsRef.current = new Set();
  }

  function toggleLessonNum(num: number) {
    setSelectedLessons((prev) =>
      prev.includes(num) ? prev.filter((x) => x !== num) : [...prev, num].sort((a, b) => a - b),
    );
    clearStalePaper();
  }

  function toggleKind(kind: string) {
    setSelectedKinds((prev) =>
      prev.includes(kind) ? prev.filter((x) => x !== kind) : [...prev, kind],
    );
  }

  function handleSubmit() {
    if (!paper) return;
    setTestError(null);
    const payload = Object.entries(answers).map(([id, answer]) => ({ id, answer }));

    const canEvaluateLocally = paper.questions.every(
      (q) => typeof q.correct_answer === "string" && q.correct_answer.length > 0,
    );

    if (canEvaluateLocally) {
      let score = 0;
      let optimisticDelta = 0;
      const results = paper.questions.map((q) => {
        const chosen = answers[q.id] || "";
        const correctAns = q.correct_answer || "";
        let isCorrect = false;
        if (q.kind === "fill") {
          const accepted = [correctAns, ...(q.accepted || [])].filter(Boolean);
          isCorrect =
            Boolean(chosen) &&
            accepted.some((a) => a.trim().toLowerCase() === chosen.trim().toLowerCase());
        } else {
          isCorrect = Boolean(chosen) && chosen === correctAns;
        }

        let ptsEarned = 0;
        if (isCorrect) {
          score += 1;
          if (!alreadyAwardedIdsRef.current.has(q.id)) {
            ptsEarned = priorWrongIdsRef.current.has(q.id) ? 5 : 10;
            alreadyAwardedIdsRef.current.add(q.id);
            optimisticDelta += ptsEarned;
          }
        } else if (chosen) {
          priorWrongIdsRef.current.add(q.id);
        }

        return {
          id: q.id,
          prompt: q.prompt,
          chosen,
          correct_answer: correctAns,
          is_correct: isCorrect,
          explanation: q.explanation || "",
          points_earned: ptsEarned,
        };
      });

      const total = results.length;
      const pct = total > 0 ? Math.round((score / total) * 100) : 0;
      const optimisticUserPoints = points + optimisticDelta;

      resultActiveRef.current = true;
      setResult({
        score,
        total,
        pct,
        points_delta: optimisticDelta,
        user_points: optimisticUserPoints,
        results,
      });

      if (optimisticDelta > 0) {
        setPointsDirect(optimisticUserPoints);
        awardPointsAnimation(optimisticDelta, submitBtnRef.current);
      }
      if (score < total) {
        setShakeKey((k) => k + 1);
      }

      const activeTestId = paper.test_id;
      void submitRandomTest(activeTestId, payload)
        .then((res) => {
          if (paperRef.current?.test_id === activeTestId) {
            if (resultActiveRef.current) {
              setResult(res);
            }
            setPointsDirect(res.user_points);
            if (res.points_delta > 0 && optimisticDelta === 0) {
              awardPointsAnimation(res.points_delta, submitBtnRef.current);
            }
          }
        })
        .catch((err) => {
          setTestError(
            err instanceof Error
              ? err.message
              : "Answers checked locally, but could not sync to server.",
          );
        });
      return;
    }

    setSubmitting(true);
    void submitRandomTest(paper.test_id, payload)
      .then((res) => {
        setResult(res);
        setPointsDirect(res.user_points);
        if (res.points_delta > 0) {
          awardPointsAnimation(res.points_delta, submitBtnRef.current);
        }
        if (res.score < res.total) {
          setShakeKey((k) => k + 1);
        }
      })
      .catch((err) => {
        setTestError(
          err instanceof Error ? err.message : "Could not submit test. Please try again.",
        );
      })
      .finally(() => {
        setSubmitting(false);
      });
  }

  const answeredCount = Object.keys(answers).length;
  const canStart = subject === "all" || (subject !== "" && selectedLessons.length > 0);

  return (
    <div className="space-y-6">
      {/* Header + Subject & Topic Selector */}
      <section className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF0FA] text-[#4F46E5]">
              <ClipboardCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#1E2A4A]">Random Practice Test</h1>
              <p className="text-sm text-[#5B6785]">
                Pick a subject and topics — a fresh set of random questions is generated every time.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!canStart || loadingPaper}
            onClick={() => void generateTest(subject, selectedLessons, selectedKinds, questionCount)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Shuffle className="h-4 w-4" />
            <span>{paper ? "New Random Test" : "Start Test"}</span>
          </button>
        </div>

        {/* Subject Pills */}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#5B6785]">1. Subject</p>
          <div className="flex flex-wrap gap-2">
            {(options?.subjects ?? []).map((subj) => {
              const empty = subj.lessons.length === 0;
              return (
                <button
                  key={subj.slug}
                  type="button"
                  disabled={empty}
                  onClick={() => {
                    setSubject(subj.slug);
                    setSelectedLessons([]);
                    clearStalePaper();
                  }}
                  className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                    empty
                      ? "cursor-not-allowed border border-[#E2E7F3] bg-[#EFF2F9] text-[#94A3B8]"
                      : subject === subj.slug
                        ? "cursor-pointer bg-[#4F46E5] text-white"
                        : "cursor-pointer border border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A] hover:bg-[#EEF0FA]"
                  }`}
                >
                  {subj.name} ({subj.lessons.length})
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setSubject("all");
                setSelectedLessons([]);
                clearStalePaper();
              }}
              className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                subject === "all"
                  ? "bg-[#4F46E5] text-white"
                  : "border border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A] hover:bg-[#EEF0FA]"
              }`}
            >
              All Subjects
            </button>
          </div>
        </div>

        {/* Lessons / Topics */}
        {activeSubjectOpt && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-[#5B6785]">
                2. Lessons / Topics
              </p>
              <span className="text-xs text-[#5B6785]">Select one or more lessons</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeSubjectOpt.lessons.map((l) => {
                const active = selectedLessons.includes(l.lesson_number);
                return (
                  <button
                    key={l.lesson_number}
                    type="button"
                    onClick={() => toggleLessonNum(l.lesson_number)}
                    className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                      active
                        ? "border-[#4F46E5] bg-[#EEF0FA] text-[#4F46E5]"
                        : "border-[#E2E7F3] bg-white text-[#5B6785] hover:bg-[#F7F8FC]"
                    }`}
                  >
                    Lesson {l.lesson_number}: {l.title} ({l.question_count} Qs)
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Question types & count */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E7F3] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#5B6785]">
              3. Question types:
            </span>
            {Object.entries(KIND_LABELS).map(([k, label]) => {
              const active = selectedKinds.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => toggleKind(k)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold ${
                    active
                      ? "bg-[#1E2A4A] text-white"
                      : "bg-[#EFF2F9] text-[#5B6785] hover:bg-[#E2E7F3]"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase text-[#5B6785]">Count:</span>
            {[5, 10, 15].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setQuestionCount(n)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold ${
                  questionCount === n
                    ? "bg-[#4F46E5] text-white"
                    : "bg-[#EFF2F9] text-[#5B6785]"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </section>

      {testError && (
        <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm font-semibold text-[#E5484D]">
          {testError}
        </div>
      )}

      {loadingPaper ? (
        <div className="h-64 animate-pulse rounded-2xl bg-[#EFF2F9]" />
      ) : !paper ? (
        <div className="rounded-2xl border border-[#E2E7F3] bg-white p-8 text-sm text-[#5B6785]">
          Choose a subject and at least one lesson above, then click Start Test.
        </div>
      ) : (
        <div className="space-y-5">
          {result && (
            <WrongShake shakeKey={shakeKey}>
              <CorrectPopCard
                popping={result.score > 0}
                className="flex items-center justify-between rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-6"
              >
                <div className="flex items-center gap-3">
                  <Award className="h-8 w-8 text-[#16A34A]" />
                  <div>
                    <h2 className="text-xl font-bold text-[#1E2A4A]">
                      Score: {result.score} / {result.total} ({result.pct}%)
                    </h2>
                    <p className="text-sm text-[#16A34A]">
                      {result.points_delta > 0
                        ? `Earned +${result.points_delta} points!`
                        : "Review your answers below."}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      resultActiveRef.current = false;
                      setAnswers({});
                      setResult(null);
                      setTestError(null);
                      setRetakeSeed((s) => s + 1);
                    }}
                    className="cursor-pointer rounded-xl border border-[#E2E7F3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1E2A4A] hover:bg-[#F7F8FC]"
                  >
                    Try Again (Reshuffle)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void generateTest(subject, selectedLessons, selectedKinds, questionCount);
                    }}
                    className="cursor-pointer rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white"
                  >
                    New Random Set
                  </button>
                </div>
              </CorrectPopCard>
            </WrongShake>
          )}

          {paper.questions.map((q, idx) => {
            const resRow = result?.results.find((r) => r.id === q.id);
            return (
              <div
                key={q.id}
                className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-[#EEF0FA] px-3 py-0.5 text-xs font-bold uppercase text-[#4F46E5]">
                    Q{idx + 1} · {KIND_LABELS[q.kind] || q.kind}
                  </span>
                  {resRow && (
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                        resRow.is_correct ? "text-[#16A34A]" : "text-[#E5484D]"
                      }`}
                    >
                      {resRow.is_correct ? (
                        <>
                          <DrawTick className="h-4 w-4" /> Right
                          {resRow.points_earned > 0 ? ` (+${resRow.points_earned})` : ""}
                        </>
                      ) : (
                        `Answer: ${resRow.correct_answer}`
                      )}
                    </span>
                  )}
                </div>

                <h3 className="text-base font-bold text-[#1E2A4A]">{q.prompt}</h3>

                {q.items.length > 0 && (
                  <ul className="space-y-1 rounded-xl bg-[#F7F8FC] p-3 text-sm text-[#475569]">
                    {q.items.map((it, k) => (
                      <li key={k}>{it}</li>
                    ))}
                  </ul>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  {shuffleOptions(q.options, retakeSeed + idx).map((opt) => {
                    const selected = answers[q.id] === opt;
                    let cls = "border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A] hover:border-[#4F46E5]";
                    if (resRow) {
                      if (opt === resRow.correct_answer) {
                        cls = "border-[#16A34A] bg-[#F0FDF4] text-[#16A34A]";
                      } else if (selected) {
                        cls = "border-[#E5484D] bg-[#FEF2F2] text-[#E5484D]";
                      }
                    } else if (selected) {
                      cls = "border-[#4F46E5] bg-[#EEF0FA] text-[#4F46E5] ring-2 ring-[#4F46E5]/20";
                    }
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={Boolean(result)}
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 text-left text-sm font-semibold ${cls}`}
                      >
                        <span>{opt}</span>
                        {selected && !result && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {resRow && resRow.explanation && (
                  <p className="rounded-xl bg-[#F7F8FC] px-4 py-2.5 text-xs text-[#475569]">
                    {resRow.explanation}
                  </p>
                )}
              </div>
            );
          })}

          {!result && (
            <div className="flex items-center justify-between rounded-2xl border border-[#E2E7F3] bg-white p-5">
              <span className="text-sm font-semibold text-[#5B6785]">
                {answeredCount} of {paper.questions.length} answered
              </span>
              <button
                ref={submitBtnRef}
                type="button"
                disabled={submitting || answeredCount === 0}
                onClick={handleSubmit}
                className="cursor-pointer rounded-xl bg-[#4F46E5] px-7 py-3 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:opacity-50"
              >
                {submitting ? "Checking..." : "Submit Test"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

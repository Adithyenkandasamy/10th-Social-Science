"use client";

import * as React from "react";
import { Award, CheckCircle2, ClipboardCheck } from "lucide-react";
import { CorrectPopCard, DrawTick, WrongShake } from "@/components/animations/feedback";
import { useAuth } from "@/components/auth-context";
import {
  fetchLessonTest,
  submitLessonTest,
  type TestPaper,
  type TestSubmitResult,
} from "@/lib/api";

export default function TestPage() {
  const { setPointsDirect, awardPointsAnimation } = useAuth();
  const [subject, setSubject] = React.useState("history");
  const [lessonNumber, setLessonNumber] = React.useState(1);
  const [paper, setPaper] = React.useState<TestPaper | null>(null);
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [result, setResult] = React.useState<TestSubmitResult | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [shakeKey, setShakeKey] = React.useState(0);
  const submitBtnRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const s = sp.get("subject");
    const l = Number(sp.get("lesson"));
    if (s) setSubject(s);
    if (l >= 1) setLessonNumber(l);
  }, []);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setResult(null);
    setAnswers({});
    fetchLessonTest(subject, lessonNumber)
      .then((res) => {
        if (active) setPaper(res);
      })
      .catch(() => {
        if (active) setPaper(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [subject, lessonNumber]);

  async function handleSubmit() {
    if (!paper) return;
    setSubmitting(true);
    try {
      const payload = Object.entries(answers).map(([id, answer]) => ({ id, answer }));
      const res = await submitLessonTest(subject, lessonNumber, payload);
      setResult(res);
      setPointsDirect(res.user_points);
      if (res.points_delta > 0) {
        awardPointsAnimation(res.points_delta, submitBtnRef.current);
      }
      if (res.score < res.total) {
        setShakeKey((k) => k + 1);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const answeredCount = Object.keys(answers).length;

  return (
    <div className="space-y-6">
      <section className="flex items-center justify-between rounded-2xl border border-[#E2E7F3] bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF0FA] text-[#4F46E5]">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#1E2A4A]">Mixed Lesson Test</h1>
            <p className="text-sm text-[#5B6785]">
              Pick a lesson and answer MCQ, Fill, Match, and Timeline questions together.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-xl border border-[#E2E7F3] bg-[#F7F8FC] px-4 py-2 text-sm font-bold text-[#1E2A4A]">
            History · Lesson 1
          </span>
        </div>
      </section>

      {loading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-[#EFF2F9]" />
      ) : !paper ? (
        <div className="rounded-2xl border border-[#E2E7F3] bg-white p-8 text-sm text-[#5B6785]">
          No test questions available for this lesson yet.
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
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setAnswers({});
                  }}
                  className="cursor-pointer rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white"
                >
                  Retake Test
                </button>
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
                    Q{idx + 1} · {q.kind}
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
                  {q.options.map((opt) => {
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

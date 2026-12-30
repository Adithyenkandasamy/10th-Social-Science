"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Coins,
  Flame,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { fetchHomeOverview, type HomeOverview } from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";

function getKolkataCalendar() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === "year")?.value ?? now.getFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value ?? now.getMonth() + 1);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? now.getDate());
  const label = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "long",
    year: "numeric",
  }).format(now);

  const totalDays = new Date(year, month, 0).getDate();
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  return { year, month, day, label, totalDays, firstWeekday };
}

export default function HomePage() {
  const { user, points, setPointsDirect } = useAuth();
  const [data, setData] = React.useState<HomeOverview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [cal, setCal] = React.useState<ReturnType<typeof getKolkataCalendar> | null>(null);

  const loadHome = React.useCallback(() => {
    setLoading(true);
    setError(null);
    return fetchHomeOverview()
      .then((res) => {
        setData(res);
        setPointsDirect(res.points);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load your overview.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, [setPointsDirect]);

  React.useEffect(() => {
    setCal(getKolkataCalendar());
    let active = true;
    fetchHomeOverview()
      .then((res) => {
        if (!active) return;
        setData(res);
        setPointsDirect(res.points);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load your overview.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setPointsDirect]);

  const activeDateSet = React.useMemo(() => new Set(data?.active_dates ?? []), [data?.active_dates]);
  const latestLesson = data?.recently_studied?.[0] ?? null;
  const focusHref = latestLesson
    ? `/subjects/${latestLesson.subject}/lessons/${latestLesson.lesson_number}`
    : "/subjects/history/lessons/1";
  const focusStage = latestLesson
    ? latestLesson.total_pct < 25
      ? "Next step: Read Short Points & 1-Mark"
      : latestLesson.total_pct < 60
        ? "Next step: 1-Mark & 2-Mark Practice"
        : latestLesson.total_pct < 90
          ? "Next step: 5-Mark, Timeline & Map"
          : "Next step: Quick Review"
    : "Start with Short Points & 1-Mark";
  const dailyGoalTarget = 10;
  const todayQuestions = data?.today_questions ?? 0;
  const todaySections = data?.today_sections ?? 0;
  const dailyGoalPct = Math.min(100, Math.round((todayQuestions / dailyGoalTarget) * 100));
  const dailyGoalDone = todayQuestions >= dailyGoalTarget;

  return (
    <div className="space-y-8">
      {error && (
        <div className="flex items-center justify-between rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] px-5 py-3.5 text-sm font-semibold text-[#E5484D]">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadHome()}
            className="cursor-pointer rounded-xl border border-[#E2E7F3] bg-white px-4 py-1.5 text-xs font-bold text-[#1E2A4A]"
          >
            Retry
          </button>
        </div>
      )}
      {/* Header Banner */}
      <section className="rounded-2xl border border-[#E2E7F3] bg-white p-7">
        <p className="text-xs font-bold uppercase tracking-wider text-[#4F46E5]">
          Home · Study Workspace
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#1E2A4A]">
          Welcome back, {user?.name || "Student"}
        </h1>
        <p className="mt-1 text-sm text-[#5B6785]">
          One calm step at a time — continue your lesson or explore the 4 textbook maps.
        </p>
      </section>

      {/* Top 3 Cards: Daily Focus (Continue + Small Goal), Points, Streak Calendar */}
      <div className="grid grid-cols-12 gap-6">
        {/* Daily Focus Card */}
        <section className="col-span-6 flex flex-col justify-between rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-5">
          {loading ? (
            <div className="space-y-3">
              <div className="h-6 w-40 animate-pulse rounded-lg bg-[#EFF2F9]" />
              <div className="h-16 animate-pulse rounded-xl bg-[#EFF2F9]" />
              <div className="h-12 animate-pulse rounded-xl bg-[#EFF2F9]" />
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#4F46E5]">
                    <Sparkles className="h-4 w-4" />
                    Continue where you left off
                  </span>
                  {latestLesson && (
                    <span className="text-xs font-bold tabular-nums text-[#4F46E5]">
                      {latestLesson.total_pct}% done
                    </span>
                  )}
                </div>

                <div>
                  <p className="text-xs font-bold uppercase" style={{ color: getSubjectTheme(latestLesson?.subject || "history").hex }}>
                    {latestLesson ? `${latestLesson.subject_name} · Lesson ${latestLesson.lesson_number}` : "History · Lesson 1"}
                  </p>
                  <h2 className="mt-0.5 text-xl font-bold text-[#1E2A4A]">
                    {latestLesson?.title || "Outbreak of World War I and Its Aftermath"}
                  </h2>
                  <p className="mt-1 text-sm text-[#5B6785]">{focusStage}</p>
                </div>

                {latestLesson && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFF2F9]">
                    <div
                      className="h-full rounded-full bg-[#4F46E5] transition-all"
                      style={{ width: `${latestLesson.total_pct}%` }}
                    />
                  </div>
                )}

                <Link
                  href={focusHref}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA]"
                >
                  <span>{latestLesson ? "Continue Lesson" : "Start Lesson 1"}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="border-t border-[#E2E7F3] pt-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#1E2A4A]">
                    <CheckCircle2
                      className={
                        dailyGoalDone ? "h-4 w-4 text-[#16A34A]" : "h-4 w-4 text-[#4F46E5]"
                      }
                    />
                    Today&apos;s small goal
                  </span>
                  <span className={dailyGoalDone ? "font-bold text-[#16A34A]" : "font-semibold text-[#5B6785]"}>
                    {todayQuestions}/{dailyGoalTarget} questions
                    {todaySections > 0 ? ` · ${todaySections} topics read` : ""}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFF2F9]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      dailyGoalDone ? "bg-[#16A34A]" : "bg-[#4F46E5]"
                    }`}
                    style={{ width: `${dailyGoalPct}%` }}
                  />
                </div>
              </div>
            </>
          )}
        </section>

        {/* Points Card */}
        <section className="col-span-3 flex flex-col justify-between rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[#B45309]">
              <Coins className="h-5 w-5 text-[#F59E0B]" />
              <span className="text-xs font-bold uppercase tracking-wider">Points</span>
            </div>
            <p className="text-4xl font-bold tabular-nums text-[#1E2A4A]">
              {data?.points ?? points}
            </p>
            <p className="text-xs leading-relaxed text-[#78350F]">
              +10 on first try · +5 on retry. No negative marks.
            </p>
          </div>

          <Link
            href="/test"
            className="mt-4 inline-flex items-center justify-between rounded-xl border border-[#FCD34D] bg-white px-4 py-2.5 text-xs font-bold text-[#B45309] hover:bg-[#FEF3C7]"
          >
            <span>Quick Practice Test</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>

        {/* Mini Calendar with Streak */}
        <section className="col-span-3 rounded-2xl border border-[#E2E7F3] bg-white p-6">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#5B6785]">Calendar</p>
              <h2 className="text-base font-bold text-[#1E2A4A]">{cal?.label || "This month"}</h2>
            </div>
            <div className="flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-1 text-xs font-bold text-[#B45309]">
              <Flame className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
              <span>{data?.streak_days ?? 0}d</span>
            </div>
          </div>

          {cal && (
            <div>
              <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-semibold text-[#5B6785]">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, idx) => (
                  <span key={idx}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs">
                {Array.from({ length: cal.firstWeekday }).map((_, idx) => (
                  <span key={`pad-${idx}`} />
                ))}
                {Array.from({ length: cal.totalDays }).map((_, idx) => {
                  const d = idx + 1;
                  const iso = `${cal.year}-${String(cal.month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                  const active = activeDateSet.has(iso);
                  const isToday = d === cal.day;
                  return (
                    <span
                      key={d}
                      className={`flex h-7 items-center justify-center rounded-lg font-semibold tabular-nums ${
                        active
                          ? "bg-[#16A34A] text-white"
                          : isToday
                            ? "border border-[#4F46E5] bg-[#EEF0FA] text-[#4F46E5]"
                            : "text-[#475569]"
                      }`}
                    >
                      {d}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Topic Overview (4 Subjects) */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[#4F46E5]" />
          <h2 className="text-xl font-bold text-[#1E2A4A]">Topic Overview</h2>
        </div>

        <div className="grid grid-cols-4 gap-5">
          {(data?.subjects ?? []).map((subj) => {
            const theme = getSubjectTheme(subj.slug);
            return (
              <Link
                key={subj.slug}
                href={`/subjects/${subj.slug}`}
                className="group rounded-2xl border border-[#E2E7F3] bg-white p-6 transition-all hover:-translate-y-0.5 hover:border-[#4F46E5]/40 hover:shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span
                    className="rounded-full px-3 py-1 text-xs font-bold"
                    style={theme.badgeStyle}
                  >
                    {subj.name}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-[#5B6785]">
                    {subj.completion_pct}%
                  </span>
                </div>

                <h3 className="mt-4 text-lg font-bold text-[#1E2A4A]">{subj.name}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[#5B6785]">
                  {theme.description}
                </p>

                <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#EFF2F9]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${subj.completion_pct}%`,
                      backgroundColor: theme.hex,
                    }}
                  />
                </div>

                <div className="mt-4 flex items-center justify-between text-xs font-semibold text-[#5B6785]">
                  <span>{subj.lesson_count} textbook units</span>
                  <span className="inline-flex items-center gap-1 text-[#4F46E5] group-hover:underline">
                    Open <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}

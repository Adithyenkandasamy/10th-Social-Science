"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Coins,
  Flame,
  History,
  ListChecks,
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
  const { user, setPointsDirect } = useAuth();
  const [data, setData] = React.useState<HomeOverview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [cal, setCal] = React.useState<ReturnType<typeof getKolkataCalendar> | null>(null);

  React.useEffect(() => {
    setCal(getKolkataCalendar());
    let active = true;
    fetchHomeOverview()
      .then((res) => {
        if (!active) return;
        setData(res);
        setPointsDirect(res.points);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setPointsDirect]);

  const activeDateSet = React.useMemo(() => new Set(data?.active_dates ?? []), [data?.active_dates]);

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <section className="flex items-center justify-between rounded-2xl border border-[#E2E7F3] bg-white p-7">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#4F46E5]">
            Home · Study Overview
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-[#1E2A4A]">
            Welcome back, {user?.name || "Student"}
          </h1>
          <p className="text-sm text-[#5B6785]">
            Pick up History Lesson 1 or explore the 4 compulsory maps step by step.
          </p>
        </div>

        <Link
          href="/subjects/history/lessons/1"
          className="inline-flex items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA]"
        >
          <span>Open History Lesson 1</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      {/* Top 3 Cards: Today's Tasks, Points & Streak, Mini Calendar */}
      <div className="grid grid-cols-12 gap-6">
        {/* Today's Tasks */}
        <section className="col-span-5 rounded-2xl border border-[#E2E7F3] bg-white p-6">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-[#4F46E5]" />
              <h2 className="text-lg font-bold text-[#1E2A4A]">Today&apos;s Tasks</h2>
            </div>
            <span className="text-xs font-semibold text-[#5B6785]">
              {data ? `${data.today_questions} questions · ${data.today_sections} sections` : ""}
            </span>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-12 animate-pulse rounded-xl bg-[#EFF2F9]" />
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {(data?.today_tasks ?? []).map((task) => (
                <div
                  key={task.id}
                  className="flex items-center justify-between rounded-xl border border-[#E2E7F3] bg-[#F7F8FC] px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <CheckCircle2
                      className={
                        task.done
                          ? "h-5 w-5 shrink-0 text-[#16A34A]"
                          : "h-5 w-5 shrink-0 text-[#CBD5E1]"
                      }
                    />
                    <span className="text-sm font-semibold text-[#1E2A4A]">{task.title}</span>
                  </div>
                  <span
                    className={
                      task.done
                        ? "rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-bold text-[#16A34A]"
                        : "text-xs font-medium text-[#5B6785]"
                    }
                  >
                    {task.progress_text}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Points & Recently Studied */}
        <section className="col-span-4 space-y-4">
          <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#B45309]">
                <Coins className="h-5 w-5 text-[#F59E0B]" />
                <span className="text-xs font-bold uppercase tracking-wider">Points</span>
              </div>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-[#B45309]">
                +10 1st try · +5 retry
              </span>
            </div>
            <p className="mt-2 text-4xl font-bold tabular-nums text-[#1E2A4A]">
              {data?.points ?? 0}
            </p>
            <p className="mt-1 text-xs text-[#78350F]">No negative marks. Every try helps.</p>
          </div>

          <div className="rounded-2xl border border-[#E2E7F3] bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <History className="h-4.5 w-4.5 text-[#4F46E5]" />
              <h2 className="text-base font-bold text-[#1E2A4A]">Recently Studied</h2>
            </div>
            {data && data.recently_studied.length > 0 ? (
              <div className="space-y-2">
                {data.recently_studied.map((item) => {
                  const theme = getSubjectTheme(item.subject);
                  return (
                    <Link
                      key={`${item.subject}-${item.lesson_number}`}
                      href={`/subjects/${item.subject}/lessons/${item.lesson_number}`}
                      className="flex items-center justify-between rounded-xl border border-[#E2E7F3] px-3.5 py-2.5 hover:bg-[#F7F8FC]"
                    >
                      <div className="min-w-0">
                        <span
                          className="text-[11px] font-bold uppercase"
                          style={{ color: theme.hex }}
                        >
                          {item.subject_name} · L{item.lesson_number}
                        </span>
                        <p className="truncate text-sm font-semibold text-[#1E2A4A]">
                          {item.title}
                        </p>
                      </div>
                      <span className="ml-2 shrink-0 text-xs font-bold text-[#4F46E5] tabular-nums">
                        {item.total_pct}%
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-xl bg-[#F7F8FC] px-3.5 py-3 text-sm text-[#5B6785]">
                Start History Lesson 1 to see your recent lessons here.
              </p>
            )}
          </div>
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

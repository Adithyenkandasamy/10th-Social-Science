"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BookOpenCheck, Flame, RotateCcw, Target } from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { ProgressRing } from "@/components/ui/progress-ring";
import {
  fetchRevisionList,
  fetchSubjects,
  fetchTodayTracking,
  type DailySummary,
  type RevisionItem,
  type SubjectSummary,
} from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

function getKolkataDateParts() {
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
  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "long",
    year: "numeric",
  }).format(now);

  const totalDays = new Date(year, month, 0).getDate();
  const firstWeekday = new Date(year, month - 1, 1).getDay();

  return { year, month, day, monthLabel, totalDays, firstWeekday };
}

export default function OverviewPage() {
  const { user } = useAuth();
  const [subjects, setSubjects] = React.useState<SubjectSummary[]>([]);
  const [todayTracking, setTodayTracking] = React.useState<DailySummary | null>(null);
  const [revisionItems, setRevisionItems] = React.useState<RevisionItem[]>([]);
  const [loadingSubjects, setLoadingSubjects] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [calendar, setCalendar] = React.useState<ReturnType<typeof getKolkataDateParts> | null>(
    null,
  );

  React.useEffect(() => {
    setCalendar(getKolkataDateParts());
    let active = true;
    Promise.all([
      fetchSubjects(),
      fetchTodayTracking().catch(() => null),
      fetchRevisionList().catch(() => []),
    ])
      .then(([subjData, trackingData, revData]) => {
        if (!active) return;
        setSubjects(subjData);
        setTodayTracking(trackingData);
        setRevisionItems(revData);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load subjects");
      })
      .finally(() => {
        if (active) setLoadingSubjects(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const totalLessons = subjects.reduce((acc, s) => acc + s.lesson_count, 0);
  const publishedLessons = subjects.reduce((acc, s) => acc + s.published_count, 0);
  const overallPct =
    subjects.length > 0
      ? Math.round(subjects.reduce((acc, s) => acc + s.completion_pct, 0) / subjects.length)
      : 0;

  const activeDateSet = new Set(todayTracking?.active_dates || []);
  const canOpenHistory1 = publishedLessons > 0;

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <p className="text-sm font-medium text-muted-foreground">
            {user?.school || "10th Standard Social Science"}
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Hello, {user?.name}
          </h1>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-2.5">
          <ProgressRing value={overallPct} size={46} strokeWidth={4} />
          <div className="text-sm">
            <p className="font-semibold">Overall progress</p>
            <p className="text-xs text-muted-foreground">
              {publishedLessons} of {totalLessons || 27} lessons open
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Middle column: Quick actions, Roadmap, Weak topics */}
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                  <BookOpenCheck className="h-4 w-4" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    Continue studying
                  </span>
                </div>
                <CardTitle>History · Lesson 1</CardTitle>
                <CardDescription>
                  Outbreak of World War I and Its Aftermath
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline" className="w-full justify-between">
                  <Link href={canOpenHistory1 ? "/subjects/history/lessons/1" : "/subjects/history"}>
                    {canOpenHistory1 ? "Open Lesson 1" : "Open History lessons"}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400">
                    <RotateCcw className="h-4 w-4" />
                    <span className="text-xs font-semibold uppercase tracking-wider">
                      Revise today
                    </span>
                  </div>
                  <Badge
                    className={
                      revisionItems.length === 0
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : undefined
                    }
                  >
                    {revisionItems.length} item{revisionItems.length === 1 ? "" : "s"}
                  </Badge>
                </div>
                <CardTitle>Revision list</CardTitle>
                <CardDescription>
                  Questions and answers you marked &quot;Need again&quot;.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {revisionItems.length === 0 ? (
                  <p className="rounded-xl bg-muted/60 px-3.5 py-2.5 text-sm text-muted-foreground">
                    Nothing marked &quot;Need again&quot; right now.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {revisionItems.slice(0, 4).map((item) => (
                      <li key={`${item.subject}-${item.lesson_number}-${item.item_id}`}>
                        <Link
                          href={`/subjects/${item.subject}/lessons/${item.lesson_number}?tab=${
                            item.item_type === "written" ? "write" : "practice"
                          }&focus=${encodeURIComponent(item.item_id)}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm transition-colors hover:bg-muted/70"
                        >
                          <div className="min-w-0">
                            <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              {item.subject_name} · L{item.lesson_number} ·{" "}
                              {item.item_type === "written" ? "Write" : "Practice"}
                            </span>
                            <span className="block truncate font-medium text-foreground">
                              {item.label}
                            </span>
                          </div>
                          <ArrowRight className="h-4 w-4 shrink-0 text-primary" />
                        </Link>
                      </li>
                    ))}
                    {revisionItems.length > 4 && (
                      <li className="pt-1 text-xs text-muted-foreground">
                        +{revisionItems.length - 4} more inside your lessons
                      </li>
                    )}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-xl">Suggested roadmap</CardTitle>
                  <CardDescription>
                    All lessons stay open. Follow this order or jump straight to any subject.
                  </CardDescription>
                </div>
                <Badge>{totalLessons || 27} lessons total</Badge>
              </div>
            </CardHeader>
            <CardContent>
              {error && (
                <p role="alert" className="mb-4 text-sm font-medium text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}

              {loadingSubjects ? (
                <div className="space-y-4">
                  {[1, 2, 3, 4].map((item) => (
                    <div key={item} className="h-20 animate-pulse rounded-xl bg-muted/70" />
                  ))}
                </div>
              ) : (
                <ol className="relative space-y-5 pl-6 before:absolute before:bottom-4 before:left-[9px] before:top-4 before:w-0.5 before:bg-border">
                  {subjects.map((subject) => {
                    const theme = getSubjectTheme(subject.slug);
                    return (
                      <li key={subject.slug} className="relative">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute -left-6 top-5 h-5 w-5 rounded-full border-4 border-card",
                            theme.dotClass,
                          )}
                        />
                        <Link
                          href={`/subjects/${subject.slug}`}
                          className="block rounded-2xl border border-border bg-background/60 p-4 transition-colors hover:bg-muted/50"
                        >
                          <div className="flex items-center justify-between gap-4">
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2.5">
                                <h3 className="text-base font-semibold text-foreground">
                                  {subject.name}
                                </h3>
                                <Badge className={theme.badgeClass}>
                                  {subject.lesson_count} lessons
                                </Badge>
                              </div>
                              <p className="text-sm text-muted-foreground">
                                {subject.published_count} open · {subject.lesson_count} total
                              </p>
                            </div>
                            <ProgressRing
                              value={subject.completion_pct}
                              size={50}
                              strokeWidth={4}
                              strokeClassName={theme.ringStroke}
                            />
                          </div>
                          <div className="mt-3">
                            <ProgressBar
                              value={subject.completion_pct}
                              barClassName={theme.barClass}
                              label={`${subject.name} completion`}
                            />
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Weak topics</CardTitle>
                <Badge>Coming soon</Badge>
              </div>
              <CardDescription>
                Topics you miss during practice will appear here for focused revision.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
                Weak topics tracking is coming soon.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Right column: Today's tracking + Streak calendar */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-muted-foreground">
                <Target className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Today&apos;s goal
                </span>
              </div>
              <CardTitle>Daily progress</CardTitle>
              <CardDescription>
                Default goal: 1 lesson section and 10 questions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-border bg-background/60 p-3">
                  <p className="text-xs text-muted-foreground">Minutes</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {todayTracking?.minutes_spent ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background/60 p-3">
                  <p className="text-xs text-muted-foreground">Score</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {todayTracking?.score_pct != null ? `${todayTracking.score_pct}%` : "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background/60 p-3">
                  <p className="text-xs text-muted-foreground">Sections</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {todayTracking?.sections_completed ?? 0} / 1
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background/60 p-3">
                  <p className="text-xs text-muted-foreground">Questions</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {todayTracking?.questions_answered ?? 0} / 10
                  </p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {todayTracking?.streak_qualified
                  ? "Today's streak goal is complete!"
                  : "Finish 1 section or 10 questions to earn today's streak."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                  <Flame className="h-4 w-4" />
                  <span className="text-xs font-semibold uppercase tracking-wider">Streak</span>
                </div>
                <span className="text-sm font-bold tabular-nums">
                  {todayTracking?.streak_days ?? 0}{" "}
                  {(todayTracking?.streak_days ?? 0) === 1 ? "day" : "days"}
                </span>
              </div>
              <CardTitle>{calendar?.monthLabel || "This month"}</CardTitle>
              <CardDescription>Asia/Kolkata day boundary</CardDescription>
            </CardHeader>
            <CardContent>
              {calendar && (
                <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
                  {["S", "M", "T", "W", "T", "F", "S"].map((label, idx) => (
                    <span key={idx} className="py-1 font-semibold text-muted-foreground">
                      {label}
                    </span>
                  ))}
                  {Array.from({ length: calendar.firstWeekday }).map((_, idx) => (
                    <span key={`empty-${idx}`} />
                  ))}
                  {Array.from({ length: calendar.totalDays }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const iso = `${calendar.year}-${String(calendar.month).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                    const isActive = activeDateSet.has(iso);
                    const isToday = dayNum === calendar.day;
                    return (
                      <span
                        key={dayNum}
                        className={cn(
                          "flex h-8 items-center justify-center rounded-lg border text-xs tabular-nums",
                          isActive
                            ? "border-amber-500 bg-amber-500/20 font-bold text-amber-900 dark:text-amber-200"
                            : isToday
                              ? "border-primary bg-primary font-bold text-primary-foreground"
                              : "border-border bg-background/50 text-muted-foreground",
                        )}
                      >
                        {dayNum}
                      </span>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

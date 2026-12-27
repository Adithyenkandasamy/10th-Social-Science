"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookCheck,
  Clock3,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { fetchAdminDashboard, type AdminDashboard } from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";

export function DashboardPanel() {
  const [data, setData] = React.useState<AdminDashboard | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    fetchAdminDashboard()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted/70" />
          ))}
        </div>
        <div className="h-56 animate-pulse rounded-2xl bg-muted/70" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <CardContent className="p-6">
          <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
            {error || "Dashboard unavailable."}
          </p>
        </CardContent>
      </Card>
    );
  }

  const stats = [
    { label: "Total Students", value: data.total_students, sub: `${data.inactive_3_plus_count} inactive 3+ days`, icon: Users },
    { label: "Active Today", value: data.active_today, sub: "Studied today (IST)", icon: Activity },
    { label: "Average Completion", value: `${data.average_completion_pct}%`, sub: "Across all students", icon: BarChart3 },
    {
      label: "Verified Lessons",
      value: `${data.verified_lessons} / ${data.total_lessons_with_content}`,
      sub: "Published to students",
      icon: BookCheck,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Admin Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Overview of registered students, today&apos;s activity, and lesson readiness.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/admin?view=students">
              View students
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/admin?view=lessons">
              Review lessons
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label}>
              <CardContent className="space-y-2 p-5">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-semibold uppercase tracking-wider">{item.label}</span>
                  <Icon className="h-4 w-4" />
                </div>
                <p className="text-3xl font-bold tabular-nums text-foreground">{item.value}</p>
                <p className="text-xs text-muted-foreground">{item.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Hardest Lessons</CardTitle>
            <CardDescription>
              Lessons with the lowest practice accuracy or completion among students.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.hardest_lessons.length === 0 ? (
              <p className="rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
                No student lesson attempts recorded yet.
              </p>
            ) : (
              data.hardest_lessons.map((lesson) => {
                const theme = getSubjectTheme(lesson.subject);
                return (
                  <div
                    key={`${lesson.subject}-${lesson.lesson_number}`}
                    className="space-y-2 rounded-xl border border-border bg-background/60 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge className={theme.badgeClass}>
                          {theme.name} {lesson.lesson_number}
                        </Badge>
                        <span className="text-sm font-semibold">{lesson.title}</span>
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                        {lesson.accuracy_pct !== null
                          ? `${lesson.accuracy_pct}% accuracy`
                          : `${lesson.avg_completion_pct}% avg`}
                      </span>
                    </div>
                    <ProgressBar value={lesson.avg_completion_pct} barClassName={theme.barClass} />
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick Checks</CardTitle>
            <CardDescription>Common admin actions for your study platform.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Link
              href="/admin?view=students"
              className="flex items-center justify-between rounded-xl border border-border bg-background/60 p-4 transition-colors hover:bg-muted/50"
            >
              <div className="flex items-center gap-3">
                <Clock3 className="h-5 w-5 text-amber-600" />
                <div>
                  <p className="font-semibold">Inactive 3+ days: {data.inactive_3_plus_count}</p>
                  <p className="text-xs text-muted-foreground">
                    Inspect individual student progress, streaks, and daily study time
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
            </Link>

            <Link
              href="/admin?view=lessons"
              className="flex items-center justify-between rounded-xl border border-border bg-background/60 p-4 transition-colors hover:bg-muted/50"
            >
              <div className="flex items-center gap-3">
                <BookCheck className="h-5 w-5 text-emerald-600" />
                <div>
                  <p className="font-semibold">
                    Unverified lessons: {data.total_lessons_with_content - data.verified_lessons}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Review notes, check answers, edit text, and publish to students
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

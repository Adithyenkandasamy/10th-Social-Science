"use client";

import * as React from "react";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Flame,
  Search,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  fetchAdminStudentDetail,
  fetchAdminStudents,
  toggleBlockStudent,
  type AdminStudentDetail,
  type AdminStudentSummary,
} from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

type StudentFilter = "all" | "active_today" | "inactive" | "blocked";

export function StudentsPanel() {
  const [students, setStudents] = React.useState<AdminStudentSummary[]>([]);
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const [detail, setDetail] = React.useState<AdminStudentDetail | null>(null);
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState<StudentFilter>("all");
  const [loading, setLoading] = React.useState(true);
  const [loadingDetail, setLoadingDetail] = React.useState(false);
  const [togglingBlock, setTogglingBlock] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadStudents = React.useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAdminStudents();
      setStudents(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load students.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  React.useEffect(() => {
    if (selectedId === null) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    fetchAdminStudentDetail(selectedId)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load student detail.");
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  async function handleBlockToggle(student: AdminStudentSummary) {
    setTogglingBlock(true);
    try {
      const nextBlocked = !student.is_blocked;
      await toggleBlockStudent(student.id, nextBlocked);
      await loadStudents();
      if (detail && detail.student.id === student.id) {
        setDetail({
          ...detail,
          student: { ...detail.student, is_blocked: nextBlocked },
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update block status.");
    } finally {
      setTogglingBlock(false);
    }
  }

  const filtered = students.filter((s) => {
    if (filter === "active_today" && s.today_minutes === 0 && s.today_sections === 0 && s.today_questions === 0) {
      return false;
    }
    if (filter === "inactive" && !s.inactive_3_plus_days) return false;
    if (filter === "blocked" && !s.is_blocked) return false;

    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.school || "").toLowerCase().includes(q)
    );
  });

  if (selectedId !== null) {
    const s = detail?.student;
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={() => setSelectedId(null)}>
          <ArrowLeft className="h-4 w-4" />
          Back to all students
        </Button>

        {loadingDetail || !detail || !s ? (
          <div className="h-56 animate-pulse rounded-2xl bg-muted/70" />
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold">{s.name}</h1>
                    {s.is_blocked && (
                      <Badge className="border-red-500/30 bg-red-500/12 text-red-700 dark:text-red-300">
                        Blocked
                      </Badge>
                    )}
                    {s.inactive_3_plus_days && !s.is_blocked && (
                      <Badge className="border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300">
                        Inactive 3+ days
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {s.email} · {s.school || "School not entered yet"}
                  </p>
                </div>

                <Button
                  variant={s.is_blocked ? "outline" : "secondary"}
                  size="sm"
                  disabled={togglingBlock}
                  onClick={() => void handleBlockToggle(s)}
                >
                  {s.is_blocked ? (
                    <>
                      <UserCheck className="h-4 w-4" />
                      Unblock student
                    </>
                  ) : (
                    <>
                      <Ban className="h-4 w-4" />
                      Block student
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">Overall completion</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">{s.overall_completion_pct}%</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">Today&apos;s study</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">{s.today_minutes} min</p>
                  <p className="text-xs text-muted-foreground">
                    {s.today_sections} sec · {s.today_questions} qs
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">Overall score</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {s.overall_score_pct !== null ? `${s.overall_score_pct}%` : "—"}
                  </p>
                  <p className="text-xs text-muted-foreground">{s.total_questions} questions</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">Streak</p>
                  <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold tabular-nums">
                    <Flame className="h-5 w-5 text-amber-500" />
                    {s.streak_days} {s.streak_days === 1 ? "day" : "days"}
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Card>
                <CardHeader>
                  <CardTitle>Lesson Progress</CardTitle>
                  <CardDescription>
                    Completion breakdown (Learn 40%, Remember 20%, Practice 20%, Write 20%).
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {detail.lessons.map((lesson) => {
                    const theme = getSubjectTheme(lesson.subject);
                    return (
                      <div
                        key={lesson.lesson_id}
                        className="space-y-2 rounded-xl border border-border bg-background/60 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge className={theme.badgeClass}>
                              {lesson.subject_name} {lesson.lesson_number}
                            </Badge>
                            <span className="text-sm font-semibold">{lesson.title}</span>
                          </div>
                          <span className="text-sm font-bold tabular-nums">{lesson.total_pct}%</span>
                        </div>
                        <ProgressBar value={lesson.total_pct} barClassName={theme.barClass} />
                        <p className="text-xs text-muted-foreground tabular-nums">
                          Learn {lesson.learn_pct}% · Remember {lesson.remember_pct}% · Practice{" "}
                          {lesson.practice_pct}% · Write {lesson.write_pct}%
                        </p>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Recent Daily Activity</CardTitle>
                  <CardDescription>Last 14 recorded days (Asia/Kolkata).</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {detail.recent_days.length === 0 ? (
                    <p className="rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
                      No daily study activity recorded yet.
                    </p>
                  ) : (
                    detail.recent_days.map((day) => (
                      <div
                        key={day.study_date}
                        className="flex items-center justify-between rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm"
                      >
                        <div>
                          <p className="font-semibold tabular-nums">{day.study_date}</p>
                          <p className="text-xs text-muted-foreground">
                            {day.minutes_spent}m · {day.sections_completed} sec · {day.questions_answered} qs
                            {day.score_pct !== null ? ` (${day.score_pct}%)` : ""}
                          </p>
                        </div>
                        {day.streak_qualified && (
                          <Badge className="border-emerald-500/30 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300">
                            Streak day
                          </Badge>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Students & Progress</h1>
        <p className="text-sm text-muted-foreground">
          View every registered student&apos;s school, overall progress, daily study time, score, and streak.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or school…"
            className="pl-10"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "all", label: `All (${students.length})` },
              { id: "active_today", label: "Active today" },
              { id: "inactive", label: "Inactive 3+ days" },
              { id: "blocked", label: "Blocked" },
            ] as const
          ).map((f) => (
            <Button
              key={f.id}
              size="sm"
              variant={filter === f.id ? "default" : "outline"}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted/70" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="font-semibold">No students match this view</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Students appear here automatically after they sign in with Google.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((student) => (
            <Card
              key={student.id}
              onClick={() => setSelectedId(student.id)}
              className="cursor-pointer transition-colors hover:border-primary/40"
            >
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-foreground">{student.name}</h2>
                      {student.is_blocked ? (
                        <Badge className="gap-1 border-red-500/30 bg-red-500/12 text-red-700 dark:text-red-300">
                          <Ban className="h-3 w-3" />
                          Blocked
                        </Badge>
                      ) : student.inactive_3_plus_days ? (
                        <Badge className="gap-1 border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300">
                          <ShieldAlert className="h-3 w-3" />
                          Inactive 3+d
                        </Badge>
                      ) : (
                        <Badge className="gap-1 border-emerald-500/30 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Active
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {student.email} · {student.school || "No school entered"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums text-muted-foreground">
                    <span>
                      Today: <strong className="text-foreground">{student.today_minutes}m</strong>
                    </span>
                    <span>
                      Score:{" "}
                      <strong className="text-foreground">
                        {student.overall_score_pct !== null ? `${student.overall_score_pct}%` : "—"}
                      </strong>
                    </span>
                    <span className={cn("font-semibold", student.streak_days > 0 ? "text-amber-600 dark:text-amber-400" : "")}>
                      Streak: {student.streak_days}d
                    </span>
                    <span className="font-bold text-foreground">
                      {student.overall_completion_pct}%
                    </span>
                  </div>
                </div>
                <ProgressBar value={student.overall_completion_pct} label={`${student.name} overall completion`} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

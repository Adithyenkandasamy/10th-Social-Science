"use client";

import * as React from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Eye,
  Info,
  Layers,
  Pencil,
  PenLine,
  Save,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  fetchAdminLesson,
  fetchAdminLessons,
  lessonImageUrl,
  saveAdminLesson,
  verifyAdminLesson,
  type AdminLessonListItem,
  type LessonDetail,
} from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

type ReviewTab = "learn" | "remember" | "practice" | "write";

interface EditTarget {
  group:
    | "sections"
    | "words"
    | "people"
    | "timeline"
    | "mcq"
    | "fill"
    | "statements"
    | "match"
    | "written";
  index: number;
}

export default function AdminReviewPage() {
  const { user } = useAuth();
  const [lessons, setLessons] = React.useState<AdminLessonListItem[]>([]);
  const [selected, setSelected] = React.useState<{ subject: string; number: number } | null>(null);
  const [lesson, setLesson] = React.useState<LessonDetail | null>(null);
  const [tab, setTab] = React.useState<ReviewTab>("learn");
  const [editTarget, setEditTarget] = React.useState<EditTarget | null>(null);
  const [draftJson, setDraftJson] = React.useState<Record<string, unknown>>({});
  const [confirmVerify, setConfirmVerify] = React.useState<"verify" | "unverify" | null>(null);
  const [loadingList, setLoadingList] = React.useState(true);
  const [loadingLesson, setLoadingLesson] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const loadList = React.useCallback(async () => {
    setLoadingList(true);
    try {
      const items = await fetchAdminLessons();
      setLessons(items);
      if (items.length > 0) {
        setSelected((prev) => prev ?? { subject: items[0].subject, number: items[0].number });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin lessons.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  React.useEffect(() => {
    if (user?.role === "admin") {
      void loadList();
    } else {
      setLoadingList(false);
    }
  }, [user, loadList]);

  React.useEffect(() => {
    if (!selected || user?.role !== "admin") return;
    let active = true;
    setLoadingLesson(true);
    setEditTarget(null);
    setConfirmVerify(null);
    setError(null);
    fetchAdminLesson(selected.subject, selected.number)
      .then((data) => {
        if (active) setLesson(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load lesson.");
      })
      .finally(() => {
        if (active) setLoadingLesson(false);
      });
    return () => {
      active = false;
    };
  }, [selected, user]);

  if (user?.role !== "admin") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Admin access required</CardTitle>
          <CardDescription>
            Only the configured admin account can review, edit, and verify lessons.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  function startEdit(group: EditTarget["group"], index: number, item: Record<string, unknown>) {
    setEditTarget({ group, index });
    setDraftJson({ ...item });
    setStatusMsg(null);
    setError(null);
  }

  async function handleSaveItem() {
    if (!lesson || !editTarget) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);

    try {
      const updatedLesson: LessonDetail = { ...lesson };
      const list = [...(updatedLesson[editTarget.group] as unknown[])];
      list[editTarget.index] = draftJson;
      (updatedLesson as unknown as Record<string, unknown>)[editTarget.group] = list;

      const saved = await saveAdminLesson(lesson.subject, lesson.number, updatedLesson);
      setLesson(saved);
      setEditTarget(null);
      setStatusMsg("Saved changes to lesson.json.");
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save changes.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleVerify(nextVerified: boolean) {
    if (!lesson) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      await verifyAdminLesson(lesson.subject, lesson.number, nextVerified);
      setLesson({ ...lesson, verified: nextVerified });
      setConfirmVerify(null);
      setStatusMsg(
        nextVerified
          ? "Lesson marked verified and published to students."
          : "Lesson set back to unverified draft (hidden from students).",
      );
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update verification status.");
    } finally {
      setSaving(false);
    }
  }

  // Collect all check flags & historical notes across the lesson
  const reviewFlags: { tab: ReviewTab; label: string; page: number; type: "check" | "note"; text: string }[] = [];
  if (lesson) {
    lesson.sections.forEach((s, i) => {
      if (s.check) reviewFlags.push({ tab: "learn", label: `Section ${i + 1}: ${s.title}`, page: s.page, type: "check", text: "Flagged for check" });
      if (s.note) reviewFlags.push({ tab: "learn", label: `Section ${i + 1}: ${s.title}`, page: s.page, type: "note", text: s.note });
    });
    lesson.statements.forEach((s, i) => {
      if (s.check) reviewFlags.push({ tab: "practice", label: `Statement ${i + 1}`, page: s.page, type: "check", text: s.q });
      if (s.note) reviewFlags.push({ tab: "practice", label: `Statement ${i + 1} note`, page: s.page, type: "note", text: s.note });
    });
    lesson.mcq.forEach((m, i) => {
      if (m.check) reviewFlags.push({ tab: "practice", label: `MCQ ${i + 1}`, page: m.page, type: "check", text: m.q });
    });
    lesson.fill.forEach((f, i) => {
      if (f.check) reviewFlags.push({ tab: "practice", label: `Fill ${i + 1}`, page: f.page, type: "check", text: f.q });
    });
    lesson.written.forEach((w, i) => {
      if (w.check) reviewFlags.push({ tab: "write", label: `Written ${i + 1} (${w.marks}m)`, page: w.page, type: "check", text: w.q });
    });
  }

  const theme = lesson ? getSubjectTheme(lesson.subject) : getSubjectTheme("history");

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary">
            <ShieldCheck className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wider">Admin Review</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Lesson Review & Verification
          </h1>
          <p className="text-sm text-muted-foreground">
            Inspect content as students see it, check page numbers and notes, edit text or answers, and mark verified.
          </p>
        </div>
      </div>

      {/* Lesson Selector */}
      <div className="flex flex-wrap gap-3">
        {loadingList ? (
          <div className="h-14 w-64 animate-pulse rounded-2xl bg-muted/70" />
        ) : (
          lessons.map((item) => {
            const isSelected =
              selected?.subject === item.subject && selected?.number === item.number;
            return (
              <button
                key={`${item.subject}-${item.number}`}
                type="button"
                onClick={() => setSelected({ subject: item.subject, number: item.number })}
                className={cn(
                  "flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors cursor-pointer",
                  isSelected
                    ? "border-primary bg-card shadow-xs ring-1 ring-primary/30"
                    : "border-border bg-card/60 hover:bg-card",
                )}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">
                      {item.subject_name} {item.number}
                    </span>
                    <Badge
                      className={
                        item.verified
                          ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
                          : "border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300"
                      }
                    >
                      {item.verified ? "Verified" : "Draft"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {item.sections_count} sections · {item.check_count} check · {item.notes_count} notes
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {statusMsg && (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {statusMsg}
        </p>
      )}

      {loadingLesson || !lesson ? (
        <div className="h-48 animate-pulse rounded-2xl bg-muted/70" />
      ) : (
        <div className="space-y-6">
          {/* Header + Verify Bar */}
          <Card className={cn("border", theme.borderClass, theme.softBgClass)}>
            <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className={theme.badgeClass}>
                    {theme.name} · Lesson {lesson.number}
                  </Badge>
                  {lesson.page_range && (
                    <Badge>
                      Book p.{lesson.page_range.book_start}–{lesson.page_range.book_end} (PDF p.
                      {lesson.page_range.pdf_start}–{lesson.page_range.pdf_end})
                    </Badge>
                  )}
                  <Badge
                    className={
                      lesson.verified
                        ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                        : "border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    }
                  >
                    {lesson.verified ? "Verified · Visible to students" : "Unverified · Admin only"}
                  </Badge>
                </div>
                <h2 className="text-xl font-bold sm:text-2xl">{lesson.title}</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!lesson.verified ? (
                  <Button
                    onClick={() => setConfirmVerify("verify")}
                    disabled={saving}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark verified
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => setConfirmVerify("unverify")}
                    disabled={saving}
                  >
                    Set to unverified
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Confirm Verify Step */}
          {confirmVerify && (
            <Card className="border-2 border-primary/40">
              <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    {confirmVerify === "verify"
                      ? `Confirm marking ${theme.name} Lesson ${lesson.number} as verified?`
                      : `Move ${theme.name} Lesson ${lesson.number} back to unverified draft?`}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {confirmVerify === "verify"
                      ? "Students will immediately see and be able to open this lesson."
                      : "Students will no longer see or access this lesson until verified again."}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setConfirmVerify(null)} disabled={saving}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => void handleToggleVerify(confirmVerify === "verify")}
                    disabled={saving}
                  >
                    {saving
                      ? "Saving…"
                      : confirmVerify === "verify"
                        ? "Confirm & Publish"
                        : "Confirm Unverify"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Check & Notes Summary */}
          {reviewFlags.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Items to review ({reviewFlags.length})
                </CardTitle>
                <CardDescription>
                  Click any flagged item to jump to its tab and edit or verify.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {reviewFlags.map((flag, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setTab(flag.tab)}
                    className={cn(
                      "flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left text-sm transition-colors cursor-pointer",
                      flag.type === "check"
                        ? "border-amber-500/40 bg-amber-50/70 hover:bg-amber-50 dark:bg-amber-950/30"
                        : "border-blue-500/30 bg-blue-50/60 hover:bg-blue-50 dark:bg-blue-950/20",
                    )}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 font-semibold">
                        <Badge
                          className={
                            flag.type === "check"
                              ? "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-300"
                              : "border-blue-500/30 bg-blue-500/15 text-blue-900 dark:text-blue-300"
                          }
                        >
                          {flag.type === "check" ? "CHECK" : "NOTE"}
                        </Badge>
                        <span>{flag.label}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{flag.text}</p>
                    </div>
                    <Badge>p.{flag.page}</Badge>
                  </button>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Student-View Tabs */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {(
              [
                { id: "learn", label: `Learn (${lesson.sections.length})`, icon: BookOpen },
                { id: "remember", label: `Remember (${lesson.people.length + lesson.words.length})`, icon: Layers },
                { id: "practice", label: `Practice (${lesson.mcq.length + lesson.fill.length + lesson.statements.length + lesson.match.length})`, icon: Sparkles },
                { id: "write", label: `Write (${lesson.written.length})`, icon: PenLine },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold transition-colors cursor-pointer",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted/60",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* LEARN REVIEW */}
          {tab === "learn" && (
            <div className="space-y-4">
              {lesson.sections.map((sec, idx) => {
                const isEditing = editTarget?.group === "sections" && editTarget.index === idx;
                return (
                  <Card
                    key={idx}
                    className={sec.check ? "border-amber-500/50" : undefined}
                  >
                    <CardHeader className="flex-row items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className={theme.badgeClass}>Section {idx + 1}</Badge>
                          <Badge>PDF p.{sec.page}</Badge>
                          {sec.check && (
                            <Badge className="border-amber-500/40 bg-amber-500/15 text-amber-900">
                              Needs check
                            </Badge>
                          )}
                        </div>
                        <CardTitle className="text-lg">{sec.title}</CardTitle>
                      </div>
                      {!isEditing && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            startEdit("sections", idx, sec as unknown as Record<string, unknown>)
                          }
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      )}
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {isEditing ? (
                        <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                          <div>
                            <label className="mb-1 block text-xs font-semibold">Title</label>
                            <Input
                              value={String(draftJson.title || "")}
                              onChange={(e) => setDraftJson({ ...draftJson, title: e.target.value })}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold">
                              Bullets (one bullet per line)
                            </label>
                            <textarea
                              rows={6}
                              value={
                                Array.isArray(draftJson.bullets)
                                  ? (draftJson.bullets as string[]).join("\n")
                                  : ""
                              }
                              onChange={(e) =>
                                setDraftJson({
                                  ...draftJson,
                                  bullets: e.target.value
                                    .split("\n")
                                    .map((line) => line.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="w-full rounded-xl border border-border bg-background p-3 text-sm"
                            />
                          </div>
                          <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
                            <div>
                              <label className="mb-1 block text-xs font-semibold">
                                Note (optional)
                              </label>
                              <Input
                                value={String(draftJson.note || "")}
                                onChange={(e) =>
                                  setDraftJson({ ...draftJson, note: e.target.value || null })
                                }
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-semibold">PDF page</label>
                              <Input
                                type="number"
                                min={1}
                                value={Number(draftJson.page || sec.page)}
                                onChange={(e) =>
                                  setDraftJson({ ...draftJson, page: Number(e.target.value) || 1 })
                                }
                              />
                            </div>
                          </div>
                          <label className="flex items-center gap-2 text-xs font-semibold">
                            <input
                              type="checkbox"
                              checked={Boolean(draftJson.check)}
                              onChange={(e) => setDraftJson({ ...draftJson, check: e.target.checked })}
                            />
                            Flag as needs check
                          </label>
                          <div className="flex gap-2">
                            <Button size="sm" onClick={() => void handleSaveItem()} disabled={saving}>
                              <Save className="h-3.5 w-3.5" />
                              {saving ? "Saving…" : "Save changes"}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setEditTarget(null)}
                            >
                              <X className="h-3.5 w-3.5" />
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div
                            className={cn(
                              "grid gap-5",
                              sec.image ? "lg:grid-cols-[minmax(0,1fr)_220px]" : "",
                            )}
                          >
                            <ul className="space-y-2 text-[15px] leading-relaxed">
                              {sec.bullets.map((b, bIdx) => (
                                <li key={bIdx} className="flex items-start gap-2.5">
                                  <span
                                    aria-hidden="true"
                                    className={cn("mt-2 h-2 w-2 shrink-0 rounded-full", theme.dotClass)}
                                  />
                                  <span>{b}</span>
                                </li>
                              ))}
                            </ul>
                            {sec.image && (
                              <figure className="rounded-xl border border-border bg-background/70 p-2">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={lessonImageUrl(lesson.subject, lesson.number, sec.image)}
                                  alt={sec.title}
                                  className="max-h-44 w-full rounded-lg object-contain"
                                />
                                <figcaption className="mt-1 text-center text-[11px] text-muted-foreground">
                                  {sec.image}
                                </figcaption>
                              </figure>
                            )}
                          </div>
                          {sec.note && (
                            <div className="flex items-start gap-2.5 rounded-xl border border-blue-500/30 bg-blue-50/70 p-3.5 text-sm text-blue-950 dark:bg-blue-950/30 dark:text-blue-200">
                              <Info className="mt-0.5 h-4 w-4 shrink-0" />
                              <p>{sec.note}</p>
                            </div>
                          )}
                        </>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {/* REMEMBER REVIEW */}
          {tab === "remember" && (
            <div className="space-y-6">
              <section className="space-y-3">
                <h3 className="text-lg font-bold">People ({lesson.people.length})</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {lesson.people.map((person, idx) => {
                    const isEditing = editTarget?.group === "people" && editTarget.index === idx;
                    return (
                      <Card key={idx}>
                        <CardContent className="space-y-3 p-4">
                          {isEditing ? (
                            <div className="space-y-2">
                              <Input
                                value={String(draftJson.name || "")}
                                onChange={(e) => setDraftJson({ ...draftJson, name: e.target.value })}
                              />
                              <textarea
                                rows={3}
                                value={String(draftJson.role || "")}
                                onChange={(e) => setDraftJson({ ...draftJson, role: e.target.value })}
                                className="w-full rounded-xl border border-border bg-background p-2.5 text-sm"
                              />
                              <div className="flex gap-2">
                                <Button size="sm" onClick={() => void handleSaveItem()} disabled={saving}>
                                  Save
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setEditTarget(null)}>
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-3">
                                {person.image && (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={lessonImageUrl(lesson.subject, lesson.number, person.image)}
                                    alt={person.name}
                                    className="h-14 w-12 shrink-0 rounded-lg border object-cover"
                                  />
                                )}
                                <div>
                                  <div className="flex items-center gap-2">
                                    <p className="font-semibold">{person.name}</p>
                                    <Badge>p.{person.page}</Badge>
                                  </div>
                                  <p className="mt-1 text-xs text-muted-foreground">{person.role}</p>
                                </div>
                              </div>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  startEdit("people", idx, person as unknown as Record<string, unknown>)
                                }
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-lg font-bold">Words ({lesson.words.length})</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {lesson.words.map((w, idx) => {
                    const isEditing = editTarget?.group === "words" && editTarget.index === idx;
                    return (
                      <Card key={idx}>
                        <CardContent className="p-4">
                          {isEditing ? (
                            <div className="space-y-2">
                              <Input
                                value={String(draftJson.word || "")}
                                onChange={(e) => setDraftJson({ ...draftJson, word: e.target.value })}
                              />
                              <Input
                                value={String(draftJson.meaning || "")}
                                onChange={(e) => setDraftJson({ ...draftJson, meaning: e.target.value })}
                              />
                              <div className="flex gap-2">
                                <Button size="sm" onClick={() => void handleSaveItem()} disabled={saving}>
                                  Save
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setEditTarget(null)}>
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold">{w.word}</span>
                                  <Badge>p.{w.page}</Badge>
                                </div>
                                <p className="mt-1 text-xs text-muted-foreground">{w.meaning}</p>
                              </div>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  startEdit("words", idx, w as unknown as Record<string, unknown>)
                                }
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-lg font-bold">Timeline ({lesson.timeline.length})</h3>
                <Card>
                  <CardContent className="divide-y divide-border p-4">
                    {lesson.timeline.map((t, idx) => {
                      const isEditing = editTarget?.group === "timeline" && editTarget.index === idx;
                      return (
                        <div key={idx} className="py-2.5 first:pt-0 last:pb-0">
                          {isEditing ? (
                            <div className="grid gap-2 sm:grid-cols-[140px_1fr_auto]">
                              <Input
                                value={String(draftJson.year || "")}
                                onChange={(e) => setDraftJson({ ...draftJson, year: e.target.value })}
                              />
                              <Input
                                value={String(draftJson.event || "")}
                                onChange={(e) => setDraftJson({ ...draftJson, event: e.target.value })}
                              />
                              <div className="flex gap-2">
                                <Button size="sm" onClick={() => void handleSaveItem()} disabled={saving}>
                                  Save
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setEditTarget(null)}>
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-sm">
                                <span className="mr-2 font-bold">{t.year}</span>
                                {t.event}
                              </p>
                              <div className="flex shrink-0 items-center gap-2">
                                <Badge>p.{t.page}</Badge>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    startEdit("timeline", idx, t as unknown as Record<string, unknown>)
                                  }
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              </section>
            </div>
          )}

          {/* PRACTICE REVIEW */}
          {tab === "practice" && (
            <div className="space-y-6">
              {/* MCQ */}
              <section className="space-y-3">
                <h3 className="text-lg font-bold">MCQ ({lesson.mcq.length})</h3>
                {lesson.mcq.map((m, idx) => {
                  const isEditing = editTarget?.group === "mcq" && editTarget.index === idx;
                  return (
                    <Card key={idx} className={m.check ? "border-amber-500/50" : undefined}>
                      <CardContent className="space-y-2 p-4">
                        {isEditing ? (
                          <div className="space-y-2">
                            <Input
                              value={String(draftJson.q || "")}
                              onChange={(e) => setDraftJson({ ...draftJson, q: e.target.value })}
                            />
                            <Input
                              value={String(draftJson.answer || "")}
                              onChange={(e) => setDraftJson({ ...draftJson, answer: e.target.value })}
                              placeholder="Correct answer"
                            />
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => void handleSaveItem()} disabled={saving}>
                                Save
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setEditTarget(null)}>
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1 text-sm">
                              <p className="font-semibold">
                                {idx + 1}. {m.q}
                              </p>
                              <p className="text-emerald-700 dark:text-emerald-400">
                                Answer: {m.answer}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <Badge>p.{m.page}</Badge>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  startEdit("mcq", idx, m as unknown as Record<string, unknown>)
                                }
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </section>

              {/* FILL */}
              <section className="space-y-3">
                <h3 className="text-lg font-bold">Fill in the blanks ({lesson.fill.length})</h3>
                {lesson.fill.map((f, idx) => {
                  const isEditing = editTarget?.group === "fill" && editTarget.index === idx;
                  return (
                    <Card key={idx}>
                      <CardContent className="p-4">
                        {isEditing ? (
                          <div className="space-y-2">
                            <Input
                              value={String(draftJson.q || "")}
                              onChange={(e) => setDraftJson({ ...draftJson, q: e.target.value })}
                            />
                            <Input
                              value={String(draftJson.answer || "")}
                              onChange={(e) => setDraftJson({ ...draftJson, answer: e.target.value })}
                            />
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => void handleSaveItem()} disabled={saving}>
                                Save
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setEditTarget(null)}>
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3 text-sm">
                            <div>
                              <p className="font-medium">
                                {idx + 1}. {f.q}
                              </p>
                              <p className="text-emerald-700 dark:text-emerald-400">
                                Answer: {f.answer}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <Badge>p.{f.page}</Badge>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  startEdit("fill", idx, f as unknown as Record<string, unknown>)
                                }
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </section>

              {/* STATEMENTS */}
              <section className="space-y-3">
                <h3 className="text-lg font-bold">Statements ({lesson.statements.length})</h3>
                {lesson.statements.map((st, idx) => {
                  const isEditing = editTarget?.group === "statements" && editTarget.index === idx;
                  return (
                    <Card key={idx} className={st.check ? "border-amber-500/60" : undefined}>
                      <CardContent className="space-y-2 p-4">
                        {isEditing ? (
                          <div className="space-y-2">
                            <textarea
                              rows={3}
                              value={String(draftJson.q || "")}
                              onChange={(e) => setDraftJson({ ...draftJson, q: e.target.value })}
                              className="w-full rounded-xl border border-border bg-background p-2.5 text-sm"
                            />
                            <Input
                              value={String(draftJson.answer || "")}
                              onChange={(e) => setDraftJson({ ...draftJson, answer: e.target.value })}
                              placeholder="Correct answer"
                            />
                            <Input
                              value={String(draftJson.note || "")}
                              onChange={(e) =>
                                setDraftJson({ ...draftJson, note: e.target.value || null })
                              }
                              placeholder="Note (optional)"
                            />
                            <label className="flex items-center gap-2 text-xs font-semibold">
                              <input
                                type="checkbox"
                                checked={Boolean(draftJson.check)}
                                onChange={(e) => setDraftJson({ ...draftJson, check: e.target.checked })}
                              />
                              Flag as needs check
                            </label>
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => void handleSaveItem()} disabled={saving}>
                                Save
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setEditTarget(null)}>
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-3 text-sm">
                            <div className="space-y-1.5">
                              <p className="whitespace-pre-line font-semibold">{st.q}</p>
                              {st.items.length > 0 && (
                                <ul className="space-y-0.5 text-xs text-muted-foreground">
                                  {st.items.map((line) => (
                                    <li key={line}>{line}</li>
                                  ))}
                                </ul>
                              )}
                              <p className="font-medium text-emerald-700 dark:text-emerald-400">
                                Answer: {st.answer}
                              </p>
                              {st.note && (
                                <p className="rounded-lg bg-blue-500/10 px-3 py-2 text-xs text-blue-900 dark:text-blue-200">
                                  {st.note}
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              {st.check && (
                                <Badge className="border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-300">
                                  CHECK
                                </Badge>
                              )}
                              <Badge>p.{st.page}</Badge>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  startEdit("statements", idx, st as unknown as Record<string, unknown>)
                                }
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </section>

              {/* MATCH */}
              <section className="space-y-3">
                <h3 className="text-lg font-bold">Match ({lesson.match.length})</h3>
                <Card>
                  <CardContent className="divide-y divide-border p-4">
                    {lesson.match.map((pair, idx) => {
                      const isEditing = editTarget?.group === "match" && editTarget.index === idx;
                      return (
                        <div key={idx} className="py-2 first:pt-0 last:pb-0">
                          {isEditing ? (
                            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                              <Input
                                value={String(draftJson.left || "")}
                                onChange={(e) => setDraftJson({ ...draftJson, left: e.target.value })}
                              />
                              <Input
                                value={String(draftJson.right || "")}
                                onChange={(e) => setDraftJson({ ...draftJson, right: e.target.value })}
                              />
                              <div className="flex gap-2">
                                <Button size="sm" onClick={() => void handleSaveItem()} disabled={saving}>
                                  Save
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setEditTarget(null)}>
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-sm">
                              <span>
                                <strong>{pair.left}</strong> → {pair.right}
                              </span>
                              <div className="flex items-center gap-2">
                                <Badge>p.{pair.page}</Badge>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    startEdit("match", idx, pair as unknown as Record<string, unknown>)
                                  }
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              </section>
            </div>
          )}

          {/* WRITE REVIEW */}
          {tab === "write" && (
            <div className="space-y-4">
              {lesson.written.map((w, idx) => {
                const isEditing = editTarget?.group === "written" && editTarget.index === idx;
                return (
                  <Card key={idx}>
                    <CardHeader className="flex-row items-start justify-between gap-3">
                      <CardTitle className="text-base">{w.q}</CardTitle>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge>{w.marks} marks</Badge>
                        <Badge>p.{w.page}</Badge>
                        {!isEditing && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              startEdit("written", idx, w as unknown as Record<string, unknown>)
                            }
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent>
                      {isEditing ? (
                        <div className="space-y-2">
                          <Input
                            value={String(draftJson.q || "")}
                            onChange={(e) => setDraftJson({ ...draftJson, q: e.target.value })}
                          />
                          <textarea
                            rows={5}
                            value={String(draftJson.answer || "")}
                            onChange={(e) => setDraftJson({ ...draftJson, answer: e.target.value })}
                            className="w-full rounded-xl border border-border bg-background p-3 text-sm"
                          />
                          <div className="flex gap-2">
                            <Button size="sm" onClick={() => void handleSaveItem()} disabled={saving}>
                              Save
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setEditTarget(null)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                          {w.answer}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Direct Student View link */}
          <div className="flex justify-end">
            <Button asChild variant="outline" size="sm">
              <a href={`/subjects/${lesson.subject}/lessons/${lesson.number}`}>
                <Eye className="h-4 w-4" />
                Open Student Lesson View
              </a>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

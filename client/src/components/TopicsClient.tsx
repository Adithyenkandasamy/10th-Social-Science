"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ChapterContent, SubjectId, SubjectInfo } from "@/lib/content";
import {
  emptyChapterProgress,
  getChapterProgress,
  getDueItemIds,
  loadProgress,
  type StudentProgressState,
} from "@/lib/progress";
import { getRecommendedNextStep } from "@/lib/recommender";
import { PageHeader } from "@/components/PageHeader";
import { ProgressRing } from "@/components/ProgressRing";

interface TopicsClientProps {
  subjects: SubjectInfo[];
  chapters: ChapterContent[];
}

const UPCOMING_HISTORY = [
  { num: 2, title: "The World between Two World Wars" },
  { num: 3, title: "World War II" },
];

const SUBJECT_BADGES: Record<SubjectId, { bg: string; text: string; emoji: string }> = {
  history: { bg: "bg-[#ffedd5]", text: "text-[#c2410c]", emoji: "🏛️" },
  geography: { bg: "bg-[#dcfce7]", text: "text-[#15803d]", emoji: "🌍" },
  civics: { bg: "bg-[#f3e8ff]", text: "text-[#7e22ce]", emoji: "⚖️" },
  economics: { bg: "bg-[#dbeafe]", text: "text-[#1d4ed8]", emoji: "📊" },
};

export function TopicsClient({ subjects, chapters }: TopicsClientProps) {
  const [progress, setProgress] = useState<StudentProgressState | null>(null);

  useEffect(() => {
    setProgress(loadProgress());
  }, []);

  return (
    <main className="space-y-6">
      <PageHeader
        backHref="/social-science"
        backLabel="Home"
        breadcrumbs={[{ label: "Home", href: "/social-science" }, { label: "Topics" }]}
        title="Social Science Topics"
        subtitle="Browse all subjects and chapters in Class 10 English Medium."
      />

      <div className="space-y-5">
        {subjects.map((subject) => {
          const badge = SUBJECT_BADGES[subject.id];
          const subjectChapters = chapters.filter((c) => c.subject === subject.id);

          return (
            <section
              key={subject.id}
              className="rounded-2xl border border-[#e5e7eb] bg-white p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-xl text-xl ${badge.bg}`}
                  >
                    {badge.emoji}
                  </span>
                  <div>
                    <h2 className="text-xl font-bold text-[#111827]">{subject.name}</h2>
                    <p className="text-sm text-[#4b5563]">{subject.description}</p>
                  </div>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${badge.bg} ${badge.text}`}>
                  {subjectChapters.length > 0
                    ? `${subjectChapters.length} Active`
                    : "Coming soon"}
                </span>
              </div>

              {subjectChapters.length > 0 && (
                <div className="mt-4 space-y-3">
                  {subjectChapters.map((ch, idx) => {
                    const prog = progress
                      ? getChapterProgress(progress, ch.id)
                      : emptyChapterProgress();
                    const rec = getRecommendedNextStep(ch, prog);
                    const objCount = ch.questions.filter((q) => q.type !== "written").length;
                    const writCount = ch.questions.filter((q) => q.type === "written").length;
                    const total =
                      ch.notes.length +
                      ch.events.length +
                      objCount +
                      writCount +
                      (ch.matches.length > 0 ? 1 : 0) +
                      2;
                    const done =
                      prog.notesRead.length +
                      prog.flashcardsDone.length +
                      prog.mcqCorrect.length +
                      prog.writtenDone.length +
                      (prog.matchesCompleted ? 1 : 0) +
                      (prog.timelineCompleted ? 1 : 0) +
                      (prog.mapCompleted ? 1 : 0);
                    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
                    const revisionCount = new Set([
                      ...prog.weakItems,
                      ...prog.mapMistakes,
                      ...getDueItemIds(prog),
                    ]).size;

                    const completedActivities = [
                      prog.notesRead.length >= ch.notes.length ? "Understand" : null,
                      prog.mcqCorrect.length >= objCount &&
                      prog.matchesCompleted &&
                      prog.timelineCompleted &&
                      prog.mapCompleted
                        ? "Practise"
                        : null,
                      prog.flashcardsDone.length >= ch.events.length ? "Remember" : null,
                      prog.writtenDone.length >= writCount ? "Write" : null,
                    ].filter(Boolean);

                    return (
                      <div
                        key={ch.id}
                        className="flex flex-col gap-4 rounded-xl border border-[#bfdbfe] bg-[#eff6ff]/40 p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-[#ffedd5] px-2 py-0.5 text-xs font-bold text-[#c2410c]">
                              Chapter {idx + 1}
                            </span>
                            {revisionCount > 0 && (
                              <span className="rounded bg-[#fffbeb] px-2 py-0.5 text-xs font-semibold text-[#b45309]">
                                {revisionCount} to revise
                              </span>
                            )}
                          </div>
                          <h3 className="text-lg font-bold text-[#111827]">{ch.title}</h3>
                          <p className="text-sm font-medium text-[#1d4ed8]">
                            Recommended: {rec.label}
                          </p>
                          <p className="text-xs text-[#4b5563]">
                            Completed:{" "}
                            {completedActivities.length > 0
                              ? completedActivities.join(", ")
                              : "Ready to begin"}
                          </p>
                        </div>

                        <div className="flex items-center gap-4">
                          <ProgressRing percent={pct} size={68} strokeWidth={7} />
                          <div className="flex flex-col gap-2">
                            <Link
                              href={rec.href}
                              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1d4ed8] px-4 text-sm font-bold text-white hover:bg-[#1e40af]"
                            >
                              {rec.ctaLabel} →
                            </Link>
                            <Link
                              href={`/chapter/${ch.id}`}
                              className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[#d1d5db] bg-white px-3 text-xs font-semibold text-[#374151]"
                            >
                              Open chapter
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {subject.id === "history" && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {UPCOMING_HISTORY.map((u) => (
                        <div
                          key={u.num}
                          className="flex items-center justify-between rounded-xl border border-[#e5e7eb] bg-[#f8f7f4] p-3.5 text-sm"
                        >
                          <div>
                            <p className="text-xs font-semibold text-[#6b7280]">Chapter {u.num}</p>
                            <p className="font-semibold text-[#374151]">{u.title}</p>
                          </div>
                          <span className="rounded bg-white px-2 py-0.5 text-xs font-medium text-[#6b7280]">
                            Soon
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </main>
  );
}

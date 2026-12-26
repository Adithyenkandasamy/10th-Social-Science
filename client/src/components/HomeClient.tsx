"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ChapterContent, SubjectInfo } from "@/lib/content";
import { clearAuth, getAuth, type AuthSession } from "@/lib/auth";
import {
  computeAccuracy,
  getChapterProgress,
  hydrateProgressFromServer,
  loadProgress,
  type StudentProgressState,
} from "@/lib/progress";
import { ProgressBar } from "@/components/ProgressBar";

interface HomeClientProps {
  subjects: SubjectInfo[];
  featuredChapter: ChapterContent | null;
}

export function HomeClient({ subjects, featuredChapter }: HomeClientProps) {
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [progress, setProgress] = useState<StudentProgressState | null>(null);

  useEffect(() => {
    const session = getAuth();
    setAuth(session);
    setProgress(loadProgress());
    if (session?.user.role === "student") {
      void hydrateProgressFromServer().then((synced) => setProgress(synced));
    }
  }, []);

  function handleLogout() {
    clearAuth();
    setAuth(null);
  }

  const chapterProg =
    progress && featuredChapter ? getChapterProgress(progress, featuredChapter.id) : null;
  const totalItems = featuredChapter
    ? featuredChapter.notes.length +
      featuredChapter.events.length +
      featuredChapter.questions.filter((q) => q.type === "mcq").length +
      featuredChapter.questions.filter((q) => q.type === "written").length +
      (featuredChapter.matches.length > 0 ? 1 : 0) +
      2
    : 0;
  const doneItems = chapterProg
    ? chapterProg.notesRead.length +
      chapterProg.flashcardsDone.length +
      chapterProg.mcqCorrect.length +
      chapterProg.writtenDone.length +
      (chapterProg.matchesCompleted ? 1 : 0) +
      (chapterProg.timelineCompleted ? 1 : 0) +
      (chapterProg.mapCompleted ? 1 : 0)
    : 0;
  const accuracy = chapterProg ? computeAccuracy(chapterProg) : null;

  return (
    <main className="space-y-8">
      <header className="border-b border-[#e5e7eb] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold uppercase tracking-wide text-[#1d4ed8]">
            Tamil Nadu Class 10 · English Medium
          </p>
          <div className="flex items-center gap-2">
            <Link
              href="/admin"
              className="min-h-[38px] inline-flex items-center rounded-lg border border-[#e5e7eb] bg-white px-3 text-sm font-medium text-[#4b5563] hover:text-[#111827]"
            >
              Admin
            </Link>
            {auth ? (
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[38px] rounded-lg border border-[#e5e7eb] bg-white px-3 text-sm font-medium text-[#4b5563] hover:text-[#111827]"
              >
                Sign out
              </button>
            ) : (
              <Link
                href="/login"
                className="min-h-[38px] inline-flex items-center rounded-lg bg-[#1d4ed8] px-3.5 text-sm font-semibold text-white hover:bg-[#1e40af]"
              >
                Student Sign In
              </Link>
            )}
          </div>
        </div>

        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#111827]">
          {auth ? `Welcome back, ${auth.user.displayName}` : "Social Science Study Desk"}
        </h1>
        <p className="mt-1.5 text-base text-[#4b5563]">
          Simple notes, flashcards, and step-by-step practice straight from your textbook.
        </p>

        {!auth && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#bfdbfe] bg-[#eff6ff] p-4">
            <p className="text-sm font-medium text-[#1e40af]">
              Sign in as a student to save your daily streak and progress across devices.
            </p>
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-lg bg-[#1d4ed8] px-4 text-sm font-semibold text-white hover:bg-[#1e40af]"
            >
              Sign in / Register
            </Link>
          </div>
        )}
      </header>

      <section aria-label="Study stats" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
          <p className="text-sm text-[#4b5563]">Daily streak</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#111827]">
            {progress ? `${progress.streak} ${progress.streak === 1 ? "day" : "days"}` : "0 days"}
          </p>
        </div>
        <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
          <p className="text-sm text-[#4b5563]">Quiz accuracy</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#111827]">
            {accuracy !== null ? `${accuracy}%` : "Not started"}
          </p>
        </div>
        <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
          <p className="text-sm text-[#4b5563]">Needs review</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#111827]">
            {chapterProg ? `${chapterProg.weakItems.length} items` : "0 items"}
          </p>
        </div>
      </section>

      {featuredChapter && (
        <section aria-label="What to study next">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#4b5563]">
            What to study next
          </h2>
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className="inline-block rounded-md bg-[#eff6ff] px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-[#1d4ed8]">
                  History · Unit 1
                </span>
                <h3 className="mt-2 text-xl font-bold text-[#111827]">{featuredChapter.title}</h3>
                <p className="mt-1 text-base text-[#4b5563]">
                  {featuredChapter.notes.length} short notes · {featuredChapter.events.length} flashcards ·{" "}
                  {featuredChapter.questions.length} questions
                </p>
              </div>
              <Link
                href={`/chapter/${featuredChapter.id}`}
                className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white transition-colors hover:bg-[#1e40af]"
              >
                Start Chapter
              </Link>
            </div>

            <div className="mt-5">
              <ProgressBar value={doneItems} max={totalItems} label="Chapter progress" />
            </div>
          </div>
        </section>
      )}

      <section aria-label="Subjects">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#4b5563]">
          Subjects
        </h2>
        <div className="divide-y divide-[#e5e7eb] overflow-hidden rounded-xl border border-[#e5e7eb] bg-white">
          {subjects.map((subject) => {
            const hasContent = subject.availableChapters.length > 0;
            return (
              <div key={subject.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="max-w-lg">
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-lg font-bold text-[#111827]">{subject.name}</h3>
                    {!hasContent && (
                      <span className="rounded-md bg-[#f3f4f6] px-2 py-0.5 text-xs font-medium text-[#4b5563]">
                        Coming soon
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-base text-[#4b5563]">{subject.description}</p>
                </div>

                {hasContent ? (
                  <Link
                    href={`/subject/${subject.id}`}
                    className="inline-flex min-h-[48px] items-center rounded-lg border border-[#d1d5db] bg-white px-4 text-base font-semibold text-[#111827] transition-colors hover:bg-[#f3f4f6]"
                  >
                    Open ({subject.availableChapters.length})
                  </Link>
                ) : (
                  <span className="inline-flex min-h-[48px] items-center px-4 text-sm font-medium text-[#9ca3af]">
                    Phase 3
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}

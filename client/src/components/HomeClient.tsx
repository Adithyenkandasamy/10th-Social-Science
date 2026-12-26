"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import type { ChapterContent, SubjectInfo } from "@/lib/content";
import { clearAuth, getAuth, loginWithFirebaseToken, type AuthSession } from "@/lib/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  computeAccuracy,
  computeLocalBadges,
  emptyChapterProgress,
  getChapterProgress,
  hydrateProgressFromServer,
  loadProgress,
  type StudentProgressState,
} from "@/lib/progress";
import { getRecommendedNextStep } from "@/lib/recommender";
import { ProgressBar } from "@/components/ProgressBar";

interface HomeClientProps {
  subjects: SubjectInfo[];
  featuredChapter: ChapterContent | null;
  isGateway?: boolean;
}

export function HomeClient({ subjects, featuredChapter, isGateway = true }: HomeClientProps) {
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [progress, setProgress] = useState<StudentProgressState | null>(null);

  useEffect(() => {
    const session = getAuth();
    setAuth(session);
    setProgress(loadProgress());
    if (session?.user.role === "student") {
      if (session.user.onboardingCompleted === false) {
        window.location.href = "/onboarding";
        return;
      }
      void hydrateProgressFromServer().then((synced) => setProgress(synced));
    }

    const fbAuth = getFirebaseAuth();
    if (!fbAuth) return;
    const unsub = onAuthStateChanged(fbAuth, async (fbUser) => {
      if (fbUser && !getAuth()) {
        try {
          const idToken = await fbUser.getIdToken();
          const syncedSession = await loginWithFirebaseToken(idToken);
          setAuth(syncedSession);
          if (syncedSession.user.onboardingCompleted === false) {
            window.location.href = "/onboarding";
            return;
          }
          const merged = await hydrateProgressFromServer();
          setProgress(merged);
        } catch {
          // Ignore silent refresh failures when offline.
        }
      }
    });
    return () => unsub();
  }, []);

  function handleLogout() {
    clearAuth();
    setAuth(null);
  }

  const chapterProg =
    progress && featuredChapter
      ? getChapterProgress(progress, featuredChapter.id)
      : emptyChapterProgress();

  const recommendation = featuredChapter
    ? getRecommendedNextStep(featuredChapter, chapterProg)
    : null;

  const totalItems = featuredChapter
    ? featuredChapter.notes.length +
      featuredChapter.events.length +
      featuredChapter.questions.filter((q) => q.type !== "written").length +
      featuredChapter.questions.filter((q) => q.type === "written").length +
      (featuredChapter.matches.length > 0 ? 1 : 0) +
      2
    : 0;
  const doneItems = featuredChapter
    ? chapterProg.notesRead.length +
      chapterProg.flashcardsDone.length +
      chapterProg.mcqCorrect.length +
      chapterProg.writtenDone.length +
      (chapterProg.matchesCompleted ? 1 : 0) +
      (chapterProg.timelineCompleted ? 1 : 0) +
      (chapterProg.mapCompleted ? 1 : 0)
    : 0;
  const accuracy = computeAccuracy(chapterProg);
  const progressPct = totalItems > 0 ? Math.min(100, Math.round((doneItems / totalItems) * 100)) : 0;
  const badges = progress ? computeLocalBadges(progress) : [];
  const earnedBadges = badges.filter((b) => b.earned);

  return (
    <main className="space-y-8">
      <header className="border-b border-[#e5e7eb] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold uppercase tracking-wide text-[#1d4ed8]">
            Tamil Nadu Class 10 · English Medium
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {isGateway && (
              <Link
                href="/social-science"
                className="inline-flex min-h-[38px] items-center rounded-lg border border-[#e5e7eb] bg-white px-3 text-sm font-medium text-[#111827] hover:bg-[#f3f4f6]"
              >
                Social Science
              </Link>
            )}
            <Link
              href="/admin"
              className="inline-flex min-h-[38px] items-center rounded-lg border border-[#e5e7eb] bg-white px-3 text-sm font-medium text-[#4b5563] hover:text-[#111827]"
            >
              Admin
            </Link>
            {auth ? (
              <>
                <Link
                  href="/login"
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-[#e5e7eb] bg-white px-3 text-sm font-medium text-[#4b5563] hover:text-[#111827]"
                >
                  Switch account
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[38px] rounded-lg border border-[#e5e7eb] bg-white px-3 text-sm font-medium text-[#4b5563] hover:text-[#111827]"
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="inline-flex min-h-[38px] items-center rounded-lg bg-[#1d4ed8] px-3.5 text-sm font-semibold text-white hover:bg-[#1e40af]"
              >
                Student Sign In
              </Link>
            )}
          </div>
        </div>

        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#111827]">
          {auth ? `Welcome back, ${auth.user.displayName}` : "Class 10 Social Science"}
        </h1>
        <p className="mt-1.5 text-base text-[#4b5563]">
          Understand → Practise → Remember → Write → Revise. One clear step at a time.
        </p>

        {!auth && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#bfdbfe] bg-[#eff6ff] p-4">
            <p className="text-sm font-medium text-[#1e40af]">
              Sign in as a student to save your daily streak and badges across devices.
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

      {featuredChapter && recommendation && (
        <section aria-label="Continue learning">
          <div className="rounded-2xl border border-[#bfdbfe] bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-lg">
                <span className="inline-block rounded-md bg-[#eff6ff] px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-[#1d4ed8]">
                  History · Unit 1
                </span>
                <h2 className="mt-2 text-2xl font-bold text-[#111827]">{featuredChapter.title}</h2>
                <p className="mt-1.5 text-base font-medium text-[#1d4ed8]">
                  Next step: {recommendation.label}
                </p>
                <p className="mt-0.5 text-sm text-[#4b5563]">
                  {recommendation.reason} · {progressPct}% complete
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href={recommendation.href}
                  className="inline-flex min-h-[52px] items-center justify-center rounded-xl bg-[#1d4ed8] px-6 text-base font-semibold text-white transition-colors hover:bg-[#1e40af]"
                >
                  Continue Learning →
                </Link>
                <Link
                  href={`/chapter/${featuredChapter.id}`}
                  className="inline-flex min-h-[52px] items-center justify-center rounded-xl border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151] hover:bg-[#f3f4f6]"
                >
                  Chapter overview
                </Link>
              </div>
            </div>

            <div className="mt-5">
              <ProgressBar value={doneItems} max={totalItems} label="Chapter progress" />
            </div>

            {recommendation.completed && (
              <div className="mt-5 border-t border-[#e5e7eb] pt-4">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[#4b5563]">
                  Optional next steps
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/chapter/${featuredChapter.id}/revise`}
                    className="inline-flex min-h-[40px] items-center rounded-lg border border-[#d1d5db] bg-white px-3.5 text-sm font-semibold text-[#111827] hover:bg-[#f3f4f6]"
                  >
                    Revise My Mistakes
                  </Link>
                  <Link
                    href={`/chapter/${featuredChapter.id}/revise`}
                    className="inline-flex min-h-[40px] items-center rounded-lg border border-[#d1d5db] bg-white px-3.5 text-sm font-semibold text-[#111827] hover:bg-[#f3f4f6]"
                  >
                    Quick Revision
                  </Link>
                  <Link
                    href={`/chapter/${featuredChapter.id}/play`}
                    className="inline-flex min-h-[40px] items-center rounded-lg border border-[#d1d5db] bg-white px-3.5 text-sm font-semibold text-[#111827] hover:bg-[#f3f4f6]"
                  >
                    Practise More
                  </Link>
                  <Link
                    href={`/chapter/${featuredChapter.id}/write`}
                    className="inline-flex min-h-[40px] items-center rounded-lg border border-[#d1d5db] bg-white px-3.5 text-sm font-semibold text-[#111827] hover:bg-[#f3f4f6]"
                  >
                    Try a Challenge
                  </Link>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <section aria-label="Study stats" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
          <p className="text-sm text-[#4b5563]">Daily streak</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#111827]">
            {progress ? `${progress.streak} ${progress.streak === 1 ? "day" : "days"}` : "0 days"}
          </p>
          {progress && progress.longestStreak > 0 && (
            <p className="mt-0.5 text-xs text-[#6b7280] tabular-nums">
              Best: {progress.longestStreak} days
            </p>
          )}
        </div>
        <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
          <p className="text-sm text-[#4b5563]">Quiz accuracy</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#111827]">
            {accuracy !== null ? `${accuracy}%` : "Ready"}
          </p>
        </div>
        <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
          <p className="text-sm text-[#4b5563]">Mistakes to revise</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#b45309]">
            {chapterProg.weakItems.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
          <p className="text-sm text-[#4b5563]">Badges earned</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#1d4ed8]">
            {earnedBadges.length} / {badges.length}
          </p>
        </div>
      </section>

      {badges.length > 0 && (
        <section aria-label="Badges" className="rounded-xl border border-[#e5e7eb] bg-white p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[#4b5563]">Badges</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {badges.map((b) => (
              <span
                key={b.id}
                className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${
                  b.earned
                    ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
                    : "border-[#e5e7eb] bg-[#f8f7f4] text-[#9ca3af]"
                }`}
              >
                {b.earned ? "✓ " : ""}
                {b.title}
              </span>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Subjects">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#4b5563]">
          Social Science Sections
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
                    Next phase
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

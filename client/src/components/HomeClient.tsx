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
  getDueItemIds,
  hydrateProgressFromServer,
  loadProgress,
  type StudentProgressState,
} from "@/lib/progress";
import { buildDailyStudyPlan, getRecommendedNextStep } from "@/lib/recommender";
import { ProgressRing } from "@/components/ProgressRing";

interface HomeClientProps {
  subjects: SubjectInfo[];
  featuredChapter: ChapterContent | null;
  isGateway?: boolean;
}

export function HomeClient({ subjects, featuredChapter }: HomeClientProps) {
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
          // Offline or backend unavailable; local progress continues working.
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
  const dailyPlan = featuredChapter ? buildDailyStudyPlan(featuredChapter, chapterProg) : [];
  const nextPlanItem = dailyPlan.find((item) => !item.done) || dailyPlan[0];

  const objectiveCount = featuredChapter
    ? featuredChapter.questions.filter((q) => q.type !== "written").length
    : 0;
  const writtenCount = featuredChapter
    ? featuredChapter.questions.filter((q) => q.type === "written").length
    : 0;

  const totalItems = featuredChapter
    ? featuredChapter.notes.length +
      featuredChapter.events.length +
      objectiveCount +
      writtenCount +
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
  const progressPct = totalItems > 0 ? Math.min(100, Math.round((doneItems / totalItems) * 100)) : 0;
  const accuracy = computeAccuracy(chapterProg);
  const dueFlashcardsCount = featuredChapter
    ? getDueItemIds(chapterProg).filter((id) =>
        featuredChapter.events.some((ev) => ev.id === id)
      ).length
    : 0;
  const badges = progress ? computeLocalBadges(progress) : [];
  const earnedBadges = badges.filter((b) => b.earned);

  const journeySteps = featuredChapter
    ? [
        {
          key: "understand",
          num: "1",
          label: "Understand",
          href: `/chapter/${featuredChapter.id}/learn`,
          done: chapterProg.notesRead.length >= featuredChapter.notes.length,
        },
        {
          key: "practise",
          num: "2",
          label: "Practise",
          href: `/chapter/${featuredChapter.id}/play`,
          done:
            chapterProg.mcqCorrect.length >= objectiveCount &&
            chapterProg.matchesCompleted &&
            chapterProg.timelineCompleted &&
            chapterProg.mapCompleted,
        },
        {
          key: "remember",
          num: "3",
          label: "Remember",
          href: `/chapter/${featuredChapter.id}/remember`,
          done: chapterProg.flashcardsDone.length >= featuredChapter.events.length,
        },
        {
          key: "write",
          num: "4",
          label: "Write",
          href: `/chapter/${featuredChapter.id}/write`,
          done: chapterProg.writtenDone.length >= writtenCount,
        },
        {
          key: "revise",
          num: "5",
          label: "Revise",
          href: `/chapter/${featuredChapter.id}/revise`,
          done: Boolean(recommendation?.completed),
        },
      ]
    : [];

  return (
    <main className="space-y-8">
      {/* Clean Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e5e7eb] pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl">
            {auth ? `Welcome back, ${auth.user.displayName}` : "Study Desk"}
          </h1>
          <p className="mt-1 text-sm text-[#4b5563]">
            Tamil Nadu Class 10 Social Science · English Medium
          </p>
        </div>

        <div className="flex items-center gap-2">
          {auth ? (
            <>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[40px] rounded-lg border border-[#e5e7eb] bg-white px-3.5 text-sm font-medium text-[#374151] hover:bg-[#f3f4f6]"
              >
                Sign out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#111827] hover:bg-[#f3f4f6]"
            >
              Sign in with Google
            </Link>
          )}
        </div>
      </header>

      {/* Main Two-Column Laptop Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Primary Column */}
        <div className="space-y-6 lg:col-span-7">
          {featuredChapter && recommendation && (
            <section
              aria-label="Continue learning"
              className="rounded-2xl border border-[#e5e7eb] bg-white p-6"
            >
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#1d4ed8]">
                    History · Unit 1
                  </p>
                  <h2 className="text-xl font-bold text-[#111827] sm:text-2xl">
                    {featuredChapter.title}
                  </h2>
                  <p className="text-sm text-[#4b5563]">
                    Next step: <span className="font-semibold text-[#111827]">{recommendation.label}</span>
                  </p>
                </div>

                <ProgressRing percent={progressPct} size={80} strokeWidth={8} />
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href={nextPlanItem ? nextPlanItem.href : recommendation.href}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#1d4ed8] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#1e40af]"
                >
                  Continue Learning →
                </Link>
                <Link
                  href={`/chapter/${featuredChapter.id}`}
                  className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#e5e7eb] bg-white px-4 text-sm font-medium text-[#374151] hover:bg-[#f9fafb]"
                >
                  Chapter overview
                </Link>
              </div>

              {recommendation.completed && (
                <div className="mt-5 flex flex-wrap gap-2 border-t border-[#e5e7eb] pt-4">
                  <Link
                    href={`/chapter/${featuredChapter.id}/revise`}
                    className="inline-flex min-h-[40px] items-center rounded-lg bg-[#15803d] px-3.5 text-sm font-semibold text-white"
                  >
                    Revise My Mistakes
                  </Link>
                  <Link
                    href={`/chapter/${featuredChapter.id}/play`}
                    className="inline-flex min-h-[40px] items-center rounded-lg border border-[#d1d5db] px-3.5 text-sm font-medium text-[#111827]"
                  >
                    Practise More
                  </Link>
                  <Link
                    href={`/chapter/${featuredChapter.id}/write`}
                    className="inline-flex min-h-[40px] items-center rounded-lg border border-[#d1d5db] px-3.5 text-sm font-medium text-[#111827]"
                  >
                    Try a Challenge
                  </Link>
                </div>
              )}
            </section>
          )}

          {/* Clean 5-Step Journey */}
          {journeySteps.length > 0 && (
            <section
              aria-label="Chapter journey"
              className="rounded-2xl border border-[#e5e7eb] bg-white p-5"
            >
              <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#6b7280]">
                Chapter Flow
              </p>
              <div className="grid grid-cols-5 gap-2">
                {journeySteps.map((step) => {
                  const isCurrent = recommendation?.stepKey === step.key;
                  return (
                    <Link
                      key={step.key}
                      href={step.href}
                      className={`flex flex-col items-center rounded-xl px-1 py-2.5 text-center transition-colors hover:bg-[#f8f9fb] ${
                        isCurrent ? "bg-[#eef2ff]" : ""
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold ${
                          step.done
                            ? "bg-[#dcfce7] text-[#15803d]"
                            : isCurrent
                            ? "bg-[#1d4ed8] text-white"
                            : "bg-[#f3f4f6] text-[#6b7280]"
                        }`}
                      >
                        {step.done ? "✓" : step.num}
                      </span>
                      <span
                        className={`mt-1.5 text-[11px] font-semibold sm:text-xs ${
                          isCurrent ? "text-[#1d4ed8]" : "text-[#374151]"
                        }`}
                      >
                        {step.label}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Compact Subjects List */}
          <section aria-label="Subjects" className="rounded-2xl border border-[#e5e7eb] bg-white">
            <div className="border-b border-[#e5e7eb] px-5 py-3.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6b7280]">
                Subjects
              </h2>
            </div>
            <div className="divide-y divide-[#e5e7eb]">
              {subjects.map((subject) => {
                const hasContent = subject.availableChapters.length > 0;
                return (
                  <div
                    key={subject.id}
                    className="flex items-center justify-between gap-4 px-5 py-3.5"
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-[#111827]">{subject.name}</h3>
                      <p className="text-xs text-[#6b7280]">{subject.description}</p>
                    </div>
                    {hasContent ? (
                      <Link
                        href={`/subject/${subject.id}`}
                        className="inline-flex min-h-[38px] shrink-0 items-center rounded-lg border border-[#d1d5db] px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#f3f4f6]"
                      >
                        Open →
                      </Link>
                    ) : (
                      <span className="shrink-0 text-xs font-medium text-[#9ca3af]">Upcoming</span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Plan & Stats Column */}
        <div className="space-y-6 lg:col-span-5">
          {dailyPlan.length > 0 && (
            <section
              aria-label="Today's study plan"
              className="rounded-2xl border border-[#e5e7eb] bg-white p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#111827]">Today’s Study Plan</h2>
                <span className="text-xs font-medium tabular-nums text-[#6b7280]">
                  {dailyPlan.filter((i) => i.done).length}/{dailyPlan.length} done
                </span>
              </div>
              <ol className="mt-3 divide-y divide-[#f3f4f6]">
                {dailyPlan.map((item, idx) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className={`flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm transition-colors hover:text-[#1d4ed8] ${
                        item.done ? "text-[#15803d] line-through opacity-75" : "text-[#111827]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                            item.done
                              ? "bg-[#dcfce7] text-[#15803d]"
                              : "bg-[#f3f4f6] text-[#374151]"
                          }`}
                        >
                          {item.done ? "✓" : idx + 1}
                        </span>
                        <span className="font-medium">{item.text}</span>
                      </span>
                      <span className="text-xs text-[#9ca3af]">→</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Clean 2x2 Metrics */}
          <section aria-label="Metrics" className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[#e5e7eb] bg-white p-4">
              <p className="text-xs font-medium text-[#6b7280]">Daily streak</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[#111827]">
                {progress ? `${progress.streak} days` : "0 days"}
              </p>
            </div>
            <div className="rounded-2xl border border-[#e5e7eb] bg-white p-4">
              <p className="text-xs font-medium text-[#6b7280]">Quiz accuracy</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[#111827]">
                {accuracy !== null ? `${accuracy}%` : "—"}
              </p>
            </div>
            <Link
              href="/chapter/history-01/revise"
              className="rounded-2xl border border-[#e5e7eb] bg-white p-4 transition-colors hover:border-[#d1d5db]"
            >
              <p className="text-xs font-medium text-[#6b7280]">Mistakes to revise</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[#b45309]">
                {chapterProg.weakItems.length}
              </p>
            </Link>
            <Link
              href="/chapter/history-01/remember"
              className="rounded-2xl border border-[#e5e7eb] bg-white p-4 transition-colors hover:border-[#d1d5db]"
            >
              <p className="text-xs font-medium text-[#6b7280]">Due flashcards</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[#1d4ed8]">
                {dueFlashcardsCount}
              </p>
            </Link>
          </section>

          {/* Compact Badges */}
          {badges.length > 0 && (
            <section
              id="badges"
              aria-label="Badges"
              className="rounded-2xl border border-[#e5e7eb] bg-white p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#111827]">Badges</h2>
                <span className="text-xs font-semibold tabular-nums text-[#6b7280]">
                  {earnedBadges.length}/{badges.length}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {badges.map((b) => (
                  <span
                    key={b.id}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                      b.earned
                        ? "border-[#86efac] bg-[#f0fdf4] text-[#15803d]"
                        : "border-[#e5e7eb] bg-[#f8f9fb] text-[#9ca3af]"
                    }`}
                  >
                    {b.earned ? "✓ " : ""}
                    {b.title}
                  </span>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

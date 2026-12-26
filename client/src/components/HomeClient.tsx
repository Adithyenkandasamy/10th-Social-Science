"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import type { ChapterContent, SubjectId, SubjectInfo } from "@/lib/content";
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

const SUBJECT_STYLES: Record<
  SubjectId,
  { card: string; badge: string; iconBg: string; iconText: string; emoji: string }
> = {
  history: {
    card: "border-[#fed7aa] bg-gradient-to-br from-[#fff7ed] to-white hover:border-[#fb923c]",
    badge: "bg-[#ffedd5] text-[#c2410c]",
    iconBg: "bg-[#ffedd5]",
    iconText: "text-[#c2410c]",
    emoji: "🏛️",
  },
  geography: {
    card: "border-[#bbf7d0] bg-gradient-to-br from-[#f0fdf4] to-white hover:border-[#4ade80]",
    badge: "bg-[#dcfce7] text-[#15803d]",
    iconBg: "bg-[#dcfce7]",
    iconText: "text-[#15803d]",
    emoji: "🌍",
  },
  civics: {
    card: "border-[#e9d5ff] bg-gradient-to-br from-[#faf5ff] to-white hover:border-[#c084fc]",
    badge: "bg-[#f3e8ff] text-[#7e22ce]",
    iconBg: "bg-[#f3e8ff]",
    iconText: "text-[#7e22ce]",
    emoji: "⚖️",
  },
  economics: {
    card: "border-[#bfdbfe] bg-gradient-to-br from-[#eff6ff] to-white hover:border-[#60a5fa]",
    badge: "bg-[#dbeafe] text-[#1d4ed8]",
    iconBg: "bg-[#dbeafe]",
    iconText: "text-[#1d4ed8]",
    emoji: "📊",
  },
};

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
          label: "Understand",
          href: `/chapter/${featuredChapter.id}/learn`,
          done: chapterProg.notesRead.length >= featuredChapter.notes.length,
          icon: "📖",
        },
        {
          key: "practise",
          label: "Practise",
          href: `/chapter/${featuredChapter.id}/play`,
          done:
            chapterProg.mcqCorrect.length >= objectiveCount &&
            chapterProg.matchesCompleted &&
            chapterProg.timelineCompleted &&
            chapterProg.mapCompleted,
          icon: "🎯",
        },
        {
          key: "remember",
          label: "Remember",
          href: `/chapter/${featuredChapter.id}/remember`,
          done: chapterProg.flashcardsDone.length >= featuredChapter.events.length,
          icon: "⚡",
        },
        {
          key: "write",
          label: "Write",
          href: `/chapter/${featuredChapter.id}/write`,
          done: chapterProg.writtenDone.length >= writtenCount,
          icon: "✍️",
        },
        {
          key: "revise",
          label: "Revise",
          href: `/chapter/${featuredChapter.id}/revise`,
          done: Boolean(recommendation?.completed),
          icon: "🔁",
        },
      ]
    : [];

  return (
    <main className="space-y-6 lg:space-y-8">
      {/* Top Greeting & Account Actions (No Admin links!) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ffedd5] px-3 py-1 text-xs font-bold text-[#c2410c]">
            <span>🔥</span>
            <span className="tabular-nums">
              {progress ? `${progress.streak} day streak` : "0 day streak"}
            </span>
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl">
            {auth ? `Welcome back, ${auth.user.displayName}` : "Welcome, Class 10 Scholar"}
          </h1>
          <p className="mt-0.5 text-sm text-[#4b5563] sm:text-base">
            Ready for your next Social Science step?
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isGateway && (
            <Link
              href="/social-science"
              className="inline-flex min-h-[40px] items-center rounded-xl border border-[#e5e7eb] bg-white px-3.5 text-sm font-semibold text-[#111827] hover:bg-[#f3f4f6] lg:hidden"
            >
              Social Science
            </Link>
          )}
          {auth ? (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-[40px] items-center rounded-xl border border-[#e5e7eb] bg-white px-3.5 text-sm font-semibold text-[#374151] hover:bg-[#f3f4f6]"
              >
                Switch account
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[40px] rounded-xl border border-[#e5e7eb] bg-white px-3.5 text-sm font-semibold text-[#374151] hover:bg-[#f3f4f6]"
              >
                Sign out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1d4ed8] px-4 text-sm font-semibold text-white transition-transform active:scale-[0.98] hover:bg-[#1e40af]"
            >
              <span>Continue with Google</span>
            </Link>
          )}
        </div>
      </div>

      {/* Main Hero Card */}
      {featuredChapter && recommendation && (
        <section
          aria-label="Continue learning"
          className="relative overflow-hidden rounded-2xl border border-[#bfdbfe] bg-gradient-to-br from-[#eff6ff] via-white to-[#fff7ed] p-5 sm:p-7"
        >
          {/* Subtle decorative CSS circles */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[#dbeafe]/60"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-12 right-24 h-28 w-28 rounded-full bg-[#ffedd5]/60"
          />

          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#ffedd5] px-2.5 py-1 text-xs font-bold text-[#c2410c]">
                  <span>🏛️</span>
                  <span>History · Chapter 1</span>
                </span>
                <span className="rounded-lg bg-white/90 px-2.5 py-1 text-xs font-semibold text-[#1d4ed8] ring-1 ring-[#bfdbfe]">
                  {recommendation.reason}
                </span>
              </div>

              <h2 className="text-xl font-bold text-[#111827] sm:text-2xl">
                {featuredChapter.title}
              </h2>

              <p className="text-base font-semibold text-[#1d4ed8]">
                Next up: {recommendation.label}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={nextPlanItem ? nextPlanItem.href : recommendation.href}
                  className="inline-flex min-h-[50px] items-center justify-center rounded-xl bg-[#1d4ed8] px-6 text-base font-bold text-white shadow-sm transition-all hover:bg-[#1e40af] active:scale-[0.98]"
                >
                  Start Today’s Plan →
                </Link>
                <Link
                  href={recommendation.href}
                  className="inline-flex min-h-[50px] items-center justify-center rounded-xl border border-[#bfdbfe] bg-white px-4 text-sm font-semibold text-[#1d4ed8] hover:bg-[#eff6ff]"
                >
                  Continue Learning
                </Link>
                <Link
                  href={`/chapter/${featuredChapter.id}`}
                  className="inline-flex min-h-[50px] items-center justify-center rounded-xl border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151] hover:bg-[#f9fafb]"
                >
                  View all steps
                </Link>
              </div>

              {dailyPlan.length > 0 && (
                <div className="mt-4 rounded-xl border border-[#e5e7eb] bg-white/95 p-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#4b5563]">
                    Today’s study plan
                  </p>
                  <ol className="space-y-1.5 text-sm">
                    {dailyPlan.map((item, idx) => (
                      <li key={item.id}>
                        <Link
                          href={item.href}
                          className={`flex items-center gap-2.5 rounded-lg px-2 py-1 transition-colors hover:bg-[#f8f7f4] ${
                            item.done ? "text-[#15803d] line-through opacity-80" : "font-medium text-[#111827]"
                          }`}
                        >
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                              item.done
                                ? "bg-[#dcfce7] text-[#15803d]"
                                : "bg-[#eff6ff] text-[#1d4ed8]"
                            }`}
                          >
                            {item.done ? "✓" : idx + 1}
                          </span>
                          <span>{item.text}</span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-4 self-start rounded-2xl border border-[#e5e7eb] bg-white/90 p-4 sm:self-center">
              <ProgressRing percent={progressPct} size={88} strokeWidth={9} />
              <div className="text-sm">
                <p className="font-bold text-[#111827]">Chapter Progress</p>
                <p className="tabular-nums text-[#4b5563]">
                  {doneItems} of {totalItems} done
                </p>
                {accuracy !== null && (
                  <p className="mt-0.5 font-semibold tabular-nums text-[#15803d]">
                    {accuracy}% accuracy
                  </p>
                )}
              </div>
            </div>
          </div>

          {recommendation.completed && (
            <div className="relative mt-5 border-t border-[#e5e7eb] pt-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#15803d]">
                Chapter complete! Choose an optional challenge:
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/chapter/${featuredChapter.id}/revise`}
                  className="inline-flex min-h-[42px] items-center rounded-xl bg-[#15803d] px-4 text-sm font-semibold text-white"
                >
                  Revise My Mistakes
                </Link>
                <Link
                  href={`/chapter/${featuredChapter.id}/revise`}
                  className="inline-flex min-h-[42px] items-center rounded-xl border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#111827]"
                >
                  Quick Revision
                </Link>
                <Link
                  href={`/chapter/${featuredChapter.id}/play`}
                  className="inline-flex min-h-[42px] items-center rounded-xl border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#111827]"
                >
                  Practise More
                </Link>
                <Link
                  href={`/chapter/${featuredChapter.id}/write`}
                  className="inline-flex min-h-[42px] items-center rounded-xl border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#111827]"
                >
                  Try a Challenge
                </Link>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Visual Progress Journey */}
      {journeySteps.length > 0 && (
        <section aria-label="Learning journey" className="rounded-2xl border border-[#e5e7eb] bg-white p-5">
          <p className="mb-4 text-xs font-bold uppercase tracking-wider text-[#4b5563]">
            Your Guided Journey
          </p>
          <div className="grid grid-cols-5 gap-1 sm:gap-2">
            {journeySteps.map((step) => {
              const isCurrent = recommendation?.stepKey === step.key;
              return (
                <Link
                  key={step.key}
                  href={step.href}
                  className={`flex flex-col items-center rounded-xl px-1 py-2 text-center transition-all hover:bg-[#f8f7f4] sm:p-2 ${
                    isCurrent ? "bg-[#eff6ff] ring-1 ring-[#bfdbfe]" : ""
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-full text-base sm:h-11 sm:w-11 sm:text-lg ${
                      step.done
                        ? "bg-[#dcfce7] text-[#15803d]"
                        : isCurrent
                        ? "bg-[#1d4ed8] text-white"
                        : "bg-[#f3f4f6] text-[#6b7280]"
                    }`}
                  >
                    {step.done ? "✓" : step.icon}
                  </span>
                  <span
                    className={`mt-1.5 text-[10px] font-semibold leading-tight sm:text-xs ${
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

      {/* Two-Column Dashboard */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Colourful Subject Cards */}
        <section aria-label="Subjects" className="space-y-3 lg:col-span-7">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#4b5563]">
            Social Science Subjects
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {subjects.map((subject) => {
              const style = SUBJECT_STYLES[subject.id];
              const hasContent = subject.availableChapters.length > 0;
              return (
                <div
                  key={subject.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 transition-all ${style.card}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex h-10 w-10 items-center justify-center rounded-xl text-xl ${style.iconBg}`}
                      >
                        {style.emoji}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${style.badge}`}>
                        {hasContent ? `${subject.availableChapters.length} Chapter` : "Coming soon"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-lg font-bold text-[#111827]">{subject.name}</h3>
                    <p className="mt-1 text-sm text-[#4b5563]">{subject.description}</p>
                  </div>

                  <div className="mt-4">
                    {hasContent ? (
                      <Link
                        href={`/subject/${subject.id}`}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-white px-4 text-sm font-bold text-[#111827] ring-1 ring-[#d1d5db] transition-colors hover:bg-[#f9fafb]"
                      >
                        Open {subject.name} →
                      </Link>
                    ) : (
                      <span className="inline-flex min-h-[40px] items-center text-xs font-semibold text-[#6b7280]">
                        Adding chapters in next update
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Visual Stats & Badges */}
        <div className="space-y-4 lg:col-span-5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#4b5563]">
            Today’s Snapshot
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[#fde68a] bg-[#fffbeb] p-4">
              <p className="text-xs font-semibold text-[#92400e]">Mistakes to revise</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#b45309]">
                {chapterProg.weakItems.length}
              </p>
              <Link
                href="/chapter/history-01/revise"
                className="mt-2 inline-block text-xs font-bold text-[#92400e] underline"
              >
                Review now →
              </Link>
            </div>

            <div className="rounded-2xl border border-[#bfdbfe] bg-[#eff6ff] p-4">
              <p className="text-xs font-semibold text-[#1e40af]">Due flashcards</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#1d4ed8]">
                {dueFlashcardsCount}
              </p>
              <Link
                href="/chapter/history-01/remember"
                className="mt-2 inline-block text-xs font-bold text-[#1e40af] underline"
              >
                Flip cards →
              </Link>
            </div>
          </div>

          {badges.length > 0 && (
            <section
              id="badges"
              aria-label="Badges"
              className="rounded-2xl border border-[#e5e7eb] bg-white p-5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span aria-hidden="true">🏅</span>
                  <h3 className="text-sm font-bold uppercase tracking-wide text-[#4b5563]">
                    Your Badges
                  </h3>
                </div>
                <span className="rounded-full bg-[#eff6ff] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#1d4ed8]">
                  {earnedBadges.length}/{badges.length}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {badges.map((b) => (
                  <span
                    key={b.id}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                      b.earned
                        ? "animate-pop-in border-[#86efac] bg-[#f0fdf4] text-[#15803d]"
                        : "border-[#e5e7eb] bg-[#f8f7f4] text-[#9ca3af]"
                    }`}
                  >
                    {b.earned ? "★ " : ""}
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

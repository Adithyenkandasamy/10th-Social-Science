"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CalendarClock, CheckCircle2, Compass, Globe2, Sparkles } from "lucide-react";
import { useAuth } from "@/components/auth-context";

export default function LandingPage() {
  const router = useRouter();
  const { user, loading, signInWithGoogle } = useAuth();
  const [signingIn, setSigningIn] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (loading || !user) return;
    router.replace(user.onboarding_completed ? "/home" : "/onboarding");
  }, [loading, user, router]);

  async function handleGoogleLogin() {
    setError(null);
    setSigningIn(true);
    try {
      const profile = await signInWithGoogle();
      router.replace(profile.onboarding_completed ? "/home" : "/onboarding");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in with Google.");
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-[#1E2A4A]">
      <header className="border-b border-[#E2E7F3] bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4F46E5] text-white">
              <Compass className="h-5 w-5" />
            </div>
            <span className="text-base font-bold tracking-tight">10th Social Science</span>
          </div>
          <span className="rounded-full bg-[#EEF0FA] px-3.5 py-1 text-xs font-semibold text-[#4F46E5]">
            Tamil Nadu State Board · Class 10
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-12 items-center gap-12 px-8 py-16">
        <section className="col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E2E7F3] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#4F46E5]">
            <Sparkles className="h-3.5 w-3.5" />
            Made for students who want simple, clear steps
          </div>

          <h1 className="text-5xl font-bold leading-tight tracking-tight text-[#1E2A4A]">
            Learn 10th Social Science in small, easy pieces.
          </h1>

          <p className="max-w-xl text-lg leading-relaxed text-[#5B6785]">
            No heavy walls of textbook text. Study short bullet points with audio, learn 1-mark,
            2-mark, and 5-mark answers step by step, practice timelines by ordering events, and
            explore India and Tamil Nadu maps interactively.
          </p>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <span className="rounded-full bg-[#FEF3C7] px-3.5 py-1.5 text-xs font-bold text-[#B45309]">
              History
            </span>
            <span className="rounded-full bg-[#CCFBF1] px-3.5 py-1.5 text-xs font-bold text-[#0F766E]">
              Geography
            </span>
            <span className="rounded-full bg-[#DBEAFE] px-3.5 py-1.5 text-xs font-bold text-[#2563EB]">
              Civics
            </span>
            <span className="rounded-full bg-[#EDE9FE] px-3.5 py-1.5 text-xs font-bold text-[#7C3AED]">
              Economics
            </span>
          </div>

          <div className="space-y-3 pt-2">
            <button
              type="button"
              disabled={signingIn || loading}
              onClick={handleGoogleLogin}
              className="inline-flex h-12 cursor-pointer items-center gap-3 rounded-xl bg-[#4F46E5] px-7 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#4338CA] disabled:opacity-60"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  d="M21.35 11.1h-9.17v2.98h5.27c-.23 1.49-1.71 4.37-5.27 4.37-3.17 0-5.76-2.62-5.76-5.85s2.59-5.85 5.76-5.85c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.8 4.23 14.7 3.3 12.18 3.3 7.11 3.3 3 7.41 3 12.5s4.11 9.2 9.18 9.2c5.3 0 8.82-3.73 8.82-8.98 0-.6-.06-1.06-.15-1.62z"
                />
              </svg>
              <span>{signingIn ? "Signing in..." : "Continue with Google"}</span>
            </button>
            {error && (
              <p role="alert" className="text-sm font-medium text-[#E5484D]">
                {error}
              </p>
            )}
          </div>
        </section>

        <section className="col-span-5 space-y-4 rounded-2xl border border-[#E2E7F3] bg-white p-7 shadow-sm">
          <h2 className="text-lg font-bold text-[#1E2A4A]">How every lesson works</h2>

          <div className="space-y-4">
            <div className="flex items-start gap-3.5 rounded-xl bg-[#F7F8FC] p-4">
              <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-[#4F46E5]" />
              <div>
                <p className="text-sm font-bold text-[#1E2A4A]">1. Learn &amp; Listen</p>
                <p className="mt-0.5 text-sm text-[#5B6785]">
                  Short bullet points, glossary words, and a Listen button on every point.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-xl bg-[#F7F8FC] p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" />
              <div>
                <p className="text-sm font-bold text-[#1E2A4A]">2. 1-Mark, 2-Mark &amp; 5-Mark Steps</p>
                <p className="mt-0.5 text-sm text-[#5B6785]">
                  Study answers first, fill missing words from a bowl, and match or arrange key points.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-xl bg-[#F7F8FC] p-4">
              <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
              <div>
                <p className="text-sm font-bold text-[#1E2A4A]">3. Timelines, Tests &amp; Maps</p>
                <p className="mt-0.5 text-sm text-[#5B6785]">
                  Practice World, India, Rivers, and Tamil Nadu maps and earn 10 points per question.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-xl bg-[#FFFBEB] p-4">
              <Globe2 className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
              <div>
                <p className="text-sm font-bold text-[#1E2A4A]">Points Without Stress</p>
                <p className="mt-0.5 text-sm text-[#5B6785]">
                  +10 on first try, +5 after retry, never negative points, and a daily streak calendar.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

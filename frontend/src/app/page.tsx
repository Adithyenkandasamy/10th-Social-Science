"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { BookOpen, CalendarClock, CheckCircle2, MapPinned, Sparkles } from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { loginWithGoogleToken } from "@/lib/api";
import { signInWithGooglePopup } from "@/lib/firebase";

const SUBJECT_PILLS = [
  { name: "History", dot: "bg-amber-500", tint: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25" },
  { name: "Geography", dot: "bg-emerald-500", tint: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/25" },
  { name: "Civics", dot: "bg-blue-500", tint: "bg-blue-500/10 text-blue-800 dark:text-blue-300 border-blue-500/25" },
  { name: "Economics", dot: "bg-purple-500", tint: "bg-purple-500/10 text-purple-800 dark:text-purple-300 border-purple-500/25" },
];

export default function IntroPage() {
  const router = useRouter();
  const { user, loading, setUser } = useAuth();
  const [signingIn, setSigningIn] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (loading || !user) return;
    if (user.role === "admin") {
      router.replace("/admin");
      return;
    }
    router.replace(user.onboarding_completed ? "/overview" : "/onboarding");
  }, [loading, user, router]);

  async function handleGoogleLogin() {
    setError(null);
    setSigningIn(true);
    try {
      const idToken = await signInWithGooglePopup();
      const loggedInUser = await loginWithGoogleToken(idToken);
      setUser(loggedInUser);
      if (loggedInUser.role === "admin") {
        router.replace("/admin");
      } else {
        router.replace(loggedInUser.onboarding_completed ? "/overview" : "/onboarding");
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not sign in with Google. Please try again.";
      setError(message);
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card">
            <BookOpen className="h-4 w-4" />
          </span>
          <span className="text-[15px] font-bold tracking-tight">10th Social Science</span>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-10 px-5 pb-16 pt-6 sm:px-8 sm:pt-12">
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="grid items-center gap-8 lg:grid-cols-[1.2fr_0.9fr]"
        >
          <div className="space-y-6">
            <Badge className="w-fit border border-border bg-card text-foreground">
              Tamil Nadu State Board · Class 10 · English Medium
            </Badge>

            <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-5xl sm:leading-[1.12]">
              Social Science, structured so you never feel lost.
            </h1>

            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
              Everything you need to understand, remember, and practice History, Geography, Civics,
              and Economics in one calm workspace without flipping through heavy pages.
            </p>

            <div className="flex flex-wrap gap-2.5">
              {SUBJECT_PILLS.map((pill) => (
                <span
                  key={pill.name}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium ${pill.tint}`}
                >
                  <span className={`h-2 w-2 rounded-full ${pill.dot}`} aria-hidden="true" />
                  {pill.name}
                </span>
              ))}
            </div>

            <div className="space-y-3 pt-2">
              <Button
                size="lg"
                onClick={handleGoogleLogin}
                disabled={signingIn || loading}
                className="w-full gap-3 sm:w-auto"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                {signingIn ? "Signing you in…" : "Continue with Google"}
              </Button>

              {error && (
                <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}

              <p className="text-sm text-muted-foreground">
                All lessons stay open. Your progress, daily streak, and revision schedule are saved
                automatically.
              </p>
            </div>
          </div>

          <Card className="p-2">
            <CardContent className="space-y-5 p-5 sm:p-6">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Inside your study space
                </p>
                <h2 className="text-xl font-semibold">Built for clear daily progress</h2>
              </div>

              <ul className="space-y-4">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="font-medium">Learn step by step</p>
                    <p className="text-sm text-muted-foreground">
                      Short sections, word meanings, story flow, and quick checks after each part.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="font-medium">Remember & practice</p>
                    <p className="text-sm text-muted-foreground">
                      Flashcards, 2-mark and 5-mark answer guides, and spaced revision for weak areas.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
                  <div>
                    <p className="font-medium">Timelines & map practice</p>
                    <p className="text-sm text-muted-foreground">
                      Dedicated Timeline, Maps, and verified Old Questions tabs ready when you need them.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <MapPinned className="mt-0.5 h-5 w-5 shrink-0 text-purple-600 dark:text-purple-400" />
                  <div>
                    <p className="font-medium">Works on phone and laptop</p>
                    <p className="text-sm text-muted-foreground">
                      Calm light and dark modes with crisp, readable text.
                    </p>
                  </div>
                </li>
              </ul>
            </CardContent>
          </Card>
        </motion.section>
      </main>
    </div>
  );
}

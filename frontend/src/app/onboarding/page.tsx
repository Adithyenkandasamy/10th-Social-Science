"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { updateStudentProfile } from "@/lib/api";

export default function OnboardingPage() {
  const router = useRouter();
  const { user, loading, setUser } = useAuth();
  const [name, setName] = React.useState("");
  const [school, setSchool] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/");
      return;
    }
    if (user.role === "admin") {
      router.replace("/admin");
      return;
    }
    if (user.onboarding_completed) {
      router.replace("/overview");
      return;
    }
    setName((prev) => prev || user.name || "");
    setSchool((prev) => prev || user.school || "");
  }, [loading, user, router]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedSchool = school.trim();
    if (!trimmedName || !trimmedSchool) {
      setError("Please enter both your name and your school name.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateStudentProfile({
        name: trimmedName,
        school: trimmedSchool,
      });
      setUser(updated);
      router.replace("/overview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <p className="text-base text-muted-foreground">Loading…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card">
            <BookOpen className="h-4 w-4" />
          </span>
          <span className="text-[15px] font-bold tracking-tight">10th Social Science</span>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto max-w-lg px-5 py-10">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl">Welcome! Confirm your details</CardTitle>
            <CardDescription>
              We only ask this once so your study overview and progress are set up for you.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <label htmlFor="student-name" className="block text-sm font-semibold">
                  Your name
                </label>
                <Input
                  id="student-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  required
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="student-school" className="block text-sm font-semibold">
                  School name
                </label>
                <Input
                  id="student-school"
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  placeholder="Type your school name"
                  required
                />
              </div>

              {error && (
                <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={saving}>
                {saving ? "Saving…" : "Go to Overview"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

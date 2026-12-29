"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Compass } from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { completeOnboarding } from "@/lib/api";

export default function OnboardingPage() {
  const router = useRouter();
  const { user, loading, refreshUser } = useAuth();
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
    if (user.onboarding_completed) {
      router.replace("/home");
      return;
    }
    if (!name && user.name) setName(user.name);
  }, [loading, user, router, name]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !school.trim()) {
      setError("Please enter both your name and school name.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await completeOnboarding(name.trim(), school.trim());
      await refreshUser();
      router.replace("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8FC] px-6 text-[#1E2A4A]">
      <div className="w-full max-w-md rounded-2xl border border-[#E2E7F3] bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4F46E5] text-white">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#1E2A4A]">Welcome to 10th Social Science</h1>
            <p className="text-sm text-[#5B6785]">Tell us your details to start studying.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="student-name" className="block text-sm font-semibold text-[#1E2A4A]">
              Your Name
            </label>
            <input
              id="student-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Kavya S"
              className="h-11 w-full rounded-xl border border-[#D4DCEB] bg-white px-3.5 text-sm text-[#1E2A4A] outline-none focus:border-[#4F46E5]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="student-school" className="block text-sm font-semibold text-[#1E2A4A]">
              School Name
            </label>
            <input
              id="student-school"
              type="text"
              required
              value={school}
              onChange={(e) => setSchool(e.target.value)}
              placeholder="e.g. Govt Girls HSS, Trichy"
              className="h-11 w-full rounded-xl border border-[#D4DCEB] bg-white px-3.5 text-sm text-[#1E2A4A] outline-none focus:border-[#4F46E5]"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-[#E5484D]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="h-11 w-full cursor-pointer rounded-xl bg-[#4F46E5] text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] disabled:opacity-60"
          >
            {saving ? "Saving..." : "Start Learning →"}
          </button>
        </form>
      </div>
    </div>
  );
}

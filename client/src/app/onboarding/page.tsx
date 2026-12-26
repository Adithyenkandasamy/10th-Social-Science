"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { completeOnboarding, getAuth } from "@/lib/auth";
import { ProgressBar } from "@/components/ProgressBar";

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const auth = getAuth();
    if (!auth) {
      router.replace("/login");
      return;
    }
    if (auth.user.onboardingCompleted) {
      router.replace("/social-science");
      return;
    }
    setDisplayName(auth.user.displayName || "");
    setSchoolName(auth.user.schoolName || "");
  }, [router]);

  async function handleFinish() {
    const auth = getAuth();
    if (!auth) {
      router.replace("/login");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await completeOnboarding(
        auth.token,
        displayName.trim(),
        schoolName.trim() || "Not added yet"
      );
      router.push("/social-science");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your profile.");
      setSaving(false);
    }
  }

  return (
    <main className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        {step > 1 ? (
          <button
            type="button"
            onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#e5e7eb] bg-white px-3.5 text-sm font-medium text-[#111827]"
          >
            ← Back
          </button>
        ) : (
          <span />
        )}
        <span className="text-sm font-semibold tabular-nums text-[#4b5563]">
          Step {step} of 3
        </span>
      </div>

      <ProgressBar value={step} max={3} />

      <section className="animate-pop-in rounded-2xl border border-[#e5e7eb] bg-white p-6 sm:p-8">
        {step === 1 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!displayName.trim()) return;
              setStep(2);
            }}
            className="space-y-5"
          >
            <div>
              <h1 className="text-2xl font-bold text-[#111827]">What should we call you?</h1>
              <p className="mt-1 text-base text-[#4b5563]">
                Enter the name you want to see on your study desk.
              </p>
            </div>

            <div>
              <label htmlFor="student-name" className="sr-only">
                Student name
              </label>
              <input
                id="student-name"
                type="text"
                required
                maxLength={64}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Enter your name"
                className="min-h-[54px] w-full rounded-xl border border-[#d1d5db] bg-white px-4 text-lg text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="min-h-[52px] w-full rounded-xl bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
            >
              Continue →
            </button>
          </form>
        )}

        {step === 2 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setStep(3);
            }}
            className="space-y-5"
          >
            <div>
              <h1 className="text-2xl font-bold text-[#111827]">Which school do you study in?</h1>
              <p className="mt-1 text-base text-[#4b5563]">
                Optional — you can also choose &ldquo;Not added yet&rdquo;.
              </p>
            </div>

            <div>
              <label htmlFor="school-name" className="sr-only">
                School name
              </label>
              <input
                id="school-name"
                type="text"
                maxLength={120}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Enter your school name"
                className="min-h-[54px] w-full rounded-xl border border-[#d1d5db] bg-white px-4 text-lg text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  setSchoolName("Not added yet");
                  setStep(3);
                }}
                className="min-h-[52px] flex-1 rounded-xl border border-[#d1d5db] bg-white px-4 text-base font-semibold text-[#374151] hover:bg-[#f3f4f6]"
              >
                Not added yet
              </button>
              <button
                type="submit"
                className="min-h-[52px] flex-1 rounded-xl bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
              >
                Continue →
              </button>
            </div>
          </form>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div className="rounded-xl border border-[#bfdbfe] bg-[#eff6ff] p-4 text-center">
              <p className="text-lg font-bold text-[#1e3a8a]">Class 10</p>
              <p className="text-base font-semibold text-[#1d4ed8]">English Medium</p>
              <p className="text-base font-semibold text-[#1d4ed8]">Social Science</p>
            </div>

            <div className="text-center">
              <h1 className="text-2xl font-bold text-[#111827]">
                You’re ready, {displayName || "Student"}!
              </h1>
              <p className="mt-1 text-base text-[#4b5563]">
                School: {schoolName.trim() || "Not added yet"}
              </p>
            </div>

            {error && (
              <p className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-sm font-medium text-[#b91c1c]">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handleFinish}
              className="min-h-[54px] w-full rounded-xl bg-[#1d4ed8] px-5 text-lg font-semibold text-white hover:bg-[#1e40af] disabled:opacity-60"
            >
              {saving ? "Saving..." : "Start Learning →"}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}

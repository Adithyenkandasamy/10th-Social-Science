"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchMe, saveAuth } from "@/lib/auth";
import { hydrateProgressFromServer } from "@/lib/progress";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    async function finishGoogleLogin() {
      const searchParams = new URLSearchParams(window.location.search);
      const errParam = searchParams.get("error");
      if (errParam) {
        setError(errParam);
        return;
      }

      const hash = window.location.hash.replace(/^#/, "");
      const hashParams = new URLSearchParams(hash);
      const token = hashParams.get("token");
      if (!token) {
        setError("Google sign-in did not return a session token. Please try again.");
        return;
      }

      try {
        const user = await fetchMe(token);
        saveAuth({ token, user });
        await hydrateProgressFromServer();
        if (!user.onboardingCompleted) {
          router.replace("/onboarding");
        } else {
          router.replace("/social-science");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not complete sign-in.");
      }
    }

    void finishGoogleLogin();
  }, [router]);

  return (
    <main className="rounded-2xl border border-[#e5e7eb] bg-white p-6 text-center">
      {error ? (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-[#111827]">Sign-in could not be completed</h1>
          <p className="text-base text-[#b91c1c]">{error}</p>
          <Link
            href="/login"
            className="inline-flex min-h-[48px] items-center rounded-xl bg-[#1d4ed8] px-5 text-base font-semibold text-white"
          >
            Back to Sign In
          </Link>
        </div>
      ) : (
        <div className="space-y-2 py-8">
          <h1 className="text-xl font-bold text-[#111827]">Signing you in...</h1>
          <p className="text-base text-[#4b5563]">
            Syncing your progress and checking your profile.
          </p>
        </div>
      )}
    </main>
  );
}

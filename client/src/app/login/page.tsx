"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { signInWithPopup } from "firebase/auth";
import {
  checkGoogleAuthStatus,
  getGoogleLoginUrl,
  loginUser,
  loginWithFirebaseToken,
  registerStudent,
} from "@/lib/auth";
import { getFirebaseAuth, googleProvider, isFirebaseConfigured } from "@/lib/firebase";
import { hydrateProgressFromServer } from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";

export default function LoginPage() {
  const router = useRouter();
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);
  const [googleNotice, setGoogleNotice] = useState("");
  const [showUsernameForm, setShowUsernameForm] = useState(false);

  const [tab, setTab] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void checkGoogleAuthStatus().then((ok) => setGoogleConfigured(ok));
  }, []);

  async function handleContinueWithGoogle() {
    setGoogleNotice("");
    setError("");
    const fbAuth = getFirebaseAuth();
    if (isFirebaseConfigured() && fbAuth) {
      setLoading(true);
      try {
        const cred = await signInWithPopup(fbAuth, googleProvider);
        const idToken = await cred.user.getIdToken();
        const session = await loginWithFirebaseToken(idToken);
        await hydrateProgressFromServer();
        if (!session.user.onboardingCompleted) {
          router.push("/onboarding");
        } else {
          router.push("/social-science");
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Google sign-in failed.";
        if (message.includes("popup-closed-by-user")) {
          setGoogleNotice("Google sign-in was cancelled. You can try again anytime.");
        } else {
          setGoogleNotice(message);
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (googleConfigured === false) {
      setGoogleNotice(
        "Google sign-in is not configured yet. Check client/.env.local or use username sign-in below."
      );
      setShowUsernameForm(true);
      return;
    }
    window.location.href = getGoogleLoginUrl();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      let session;
      if (tab === "login") {
        session = await loginUser(username, password);
        if (session.user.role === "admin") {
          router.push("/admin");
          return;
        }
      } else {
        session = await registerStudent(username, displayName, password);
      }
      await hydrateProgressFromServer();
      if (!session.user.onboardingCompleted && tab === "register") {
        router.push("/onboarding");
      } else {
        router.push("/social-science");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="space-y-6">
      <PageHeader
        backHref="/social-science"
        backLabel="Home"
        title="Welcome to Class 10 Social Science"
        subtitle="Understand clearly. Practise interactively. Remember better."
      />

      <section className="rounded-2xl border border-[#e5e7eb] bg-white p-6 space-y-5">
        <button
          type="button"
          onClick={handleContinueWithGoogle}
          className="flex min-h-[52px] w-full items-center justify-center gap-3 rounded-xl border border-[#d1d5db] bg-white px-5 text-base font-semibold text-[#111827] transition-colors hover:bg-[#f9fafb]"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#eff6ff] text-sm font-bold text-[#1d4ed8]"
          >
            G
          </span>
          <span>Continue with Google</span>
        </button>

        {googleNotice && (
          <div className="rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5 text-sm text-[#92400e]">
            {googleNotice}
          </div>
        )}

        <div className="border-t border-[#e5e7eb] pt-4">
          <button
            type="button"
            onClick={() => setShowUsernameForm((prev) => !prev)}
            className="text-sm font-semibold text-[#4b5563] hover:text-[#111827]"
          >
            {showUsernameForm ? "Hide username sign-in ↑" : "Use username & password instead →"}
          </button>

          {showUsernameForm && (
            <div className="mt-4 space-y-4">
              <div className="inline-flex rounded-lg border border-[#e5e7eb] bg-[#f8f7f4] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab("login");
                    setError("");
                  }}
                  className={`min-h-[40px] rounded-md px-4 text-sm font-semibold ${
                    tab === "login" ? "bg-[#1d4ed8] text-white" : "text-[#4b5563]"
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab("register");
                    setError("");
                  }}
                  className={`min-h-[40px] rounded-md px-4 text-sm font-semibold ${
                    tab === "register" ? "bg-[#1d4ed8] text-white" : "text-[#4b5563]"
                  }`}
                >
                  Create account
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="username" className="block text-sm font-semibold text-[#111827]">
                    Username
                  </label>
                  <input
                    id="username"
                    type="text"
                    required
                    minLength={3}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. arun10"
                    className="mt-1.5 min-h-[48px] w-full rounded-lg border border-[#d1d5db] bg-white px-3.5 text-base text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
                  />
                </div>

                {tab === "register" && (
                  <div>
                    <label
                      htmlFor="displayName"
                      className="block text-sm font-semibold text-[#111827]"
                    >
                      Your Name
                    </label>
                    <input
                      id="displayName"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Arun Kumar"
                      className="mt-1.5 min-h-[48px] w-full rounded-lg border border-[#d1d5db] bg-white px-3.5 text-base text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="password" className="block text-sm font-semibold text-[#111827]">
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    minLength={4}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 4 characters"
                    className="mt-1.5 min-h-[48px] w-full rounded-lg border border-[#d1d5db] bg-white px-3.5 text-base text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
                  />
                </div>

                {error && (
                  <p className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-sm font-medium text-[#b91c1c]">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[48px] w-full rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af] disabled:opacity-60"
                >
                  {loading
                    ? "Please wait..."
                    : tab === "login"
                    ? "Sign in"
                    : "Create student account"}
                </button>
              </form>
            </div>
          )}
        </div>

        <div className="border-t border-[#e5e7eb] pt-4 text-sm text-[#4b5563]">
          Admin access?{" "}
          <Link href="/admin" className="font-semibold text-[#1d4ed8] hover:underline">
            Go to Admin Dashboard →
          </Link>
        </div>
      </section>
    </main>
  );
}

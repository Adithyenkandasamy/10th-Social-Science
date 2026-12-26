"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { loginUser, registerStudent } from "@/lib/auth";
import { hydrateProgressFromServer } from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";

export default function LoginPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (tab === "login") {
        const session = await loginUser(username, password);
        if (session.user.role === "admin") {
          router.push("/admin");
          return;
        }
      } else {
        await registerStudent(username, displayName, password);
      }
      await hydrateProgressFromServer();
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="space-y-6">
      <PageHeader
        backHref="/"
        backLabel="Home"
        title="Student Sign In"
        subtitle="Sign in or create a student account to save your daily streak and progress."
      />

      <div className="rounded-xl border border-[#e5e7eb] bg-white p-6">
        <div className="mb-5 inline-flex rounded-lg border border-[#e5e7eb] bg-[#f8f7f4] p-1">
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
            Create student account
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
              <label htmlFor="displayName" className="block text-sm font-semibold text-[#111827]">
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
              : "Create account"}
          </button>
        </form>

        <div className="mt-5 border-t border-[#e5e7eb] pt-4 text-sm text-[#4b5563]">
          Are you a teacher or admin?{" "}
          <Link href="/admin" className="font-semibold text-[#1d4ed8] hover:underline">
            Go to Admin Streaks →
          </Link>
        </div>
      </div>
    </main>
  );
}

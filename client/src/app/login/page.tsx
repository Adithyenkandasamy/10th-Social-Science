"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { loginWithPin } from "@/lib/auth";
import { hydrateProgressFromServer } from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";

export default function LoginPage() {
  const router = useRouter();
  const [loginCode, setLoginCode] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handlePinLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await loginWithPin(loginCode, pin);
      await hydrateProgressFromServer();
      router.push("/social-science");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-md space-y-6">
      <PageHeader
        backHref="/social-science"
        backLabel="Home"
        title="Student Sign In"
        subtitle="Enter your Login Code and 4-digit PIN. Your progress stays saved."
      />

      <section className="rounded-2xl border border-[#e5e7eb] bg-white p-6">
        <form onSubmit={handlePinLogin} className="space-y-4">
          <div>
            <label htmlFor="loginCode" className="block text-sm font-semibold text-[#17233C]">
              Login Code
            </label>
            <input
              id="loginCode"
              type="text"
              required
              autoCapitalize="characters"
              value={loginCode}
              onChange={(e) => setLoginCode(e.target.value.toUpperCase())}
              placeholder="e.g. TN1001"
              className="mt-1.5 min-h-[48px] w-full rounded-xl border border-[#d1d5db] bg-white px-4 text-base font-semibold uppercase tracking-wider text-[#17233C] focus:border-[#2447B5] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="pin" className="block text-sm font-semibold text-[#17233C]">
              4-Digit PIN
            </label>
            <input
              id="pin"
              type="password"
              inputMode="numeric"
              required
              minLength={4}
              maxLength={12}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              className="mt-1.5 min-h-[48px] w-full rounded-xl border border-[#d1d5db] bg-white px-4 text-base tracking-widest text-[#17233C] focus:border-[#2447B5] focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-sm font-medium text-[#b91c1c]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-[48px] w-full rounded-xl bg-[#2447B5] px-5 text-base font-semibold text-white hover:bg-[#1d3a96] disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <p className="mt-4 text-xs text-[#4b5563]">
          Forgot your PIN? Ask your school admin to reset it. You can still study offline anytime.
        </p>
      </section>
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";
import {
  clearAuth,
  fetchAdminStudents,
  getAuth,
  loginUser,
  type AdminStudentRow,
  type AuthSession,
} from "@/lib/auth";
import { PageHeader } from "@/components/PageHeader";

export default function AdminPage() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [students, setStudents] = useState<AdminStudentRow[]>([]);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function loadStudents(token: string) {
    setLoading(true);
    setError("");
    try {
      const rows = await fetchAdminStudents(token);
      setStudents(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load student streaks.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const auth = getAuth();
    setSession(auth);
    if (auth?.user.role === "admin") {
      void loadStudents(auth.token);
    }
  }, []);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const next = await loginUser(username, password);
      if (next.user.role !== "admin") {
        clearAuth();
        throw new Error("This account does not have admin access.");
      }
      setSession(next);
      await loadStudents(next.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    clearAuth();
    setSession(null);
    setStudents([]);
  }

  const today = new Date().toISOString().slice(0, 10);
  const activeTodayCount = students.filter((s) => s.lastStudyDate === today).length;
  const topStreak = students.reduce((max, s) => Math.max(max, s.streak), 0);

  return (
    <main className="space-y-6">
      <PageHeader
        backHref="/"
        backLabel="Home"
        title="Admin: Student Streaks"
        subtitle="Track student daily study streaks and chapter progress."
      />

      {!session || session.user.role !== "admin" ? (
        <section className="rounded-xl border border-[#e5e7eb] bg-white p-6">
          <h2 className="text-lg font-bold text-[#111827]">Admin Sign In</h2>
          <p className="mt-1 text-sm text-[#4b5563]">
            Sign in with your admin credentials configured in server/.env.
          </p>

          <form onSubmit={handleAdminLogin} className="mt-4 space-y-4">
            <div>
              <label htmlFor="admin-user" className="block text-sm font-semibold text-[#111827]">
                Admin Username
              </label>
              <input
                id="admin-user"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1.5 min-h-[48px] w-full rounded-lg border border-[#d1d5db] bg-white px-3.5 text-base text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="admin-pass" className="block text-sm font-semibold text-[#111827]">
                Password
              </label>
              <input
                id="admin-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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
              {loading ? "Signing in..." : "Sign in as Admin"}
            </button>
          </form>
        </section>
      ) : (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[#4b5563]">
              Signed in as <span className="font-semibold text-[#111827]">{session.user.username}</span>
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void loadStudents(session.token)}
                className="min-h-[40px] rounded-lg border border-[#d1d5db] bg-white px-3.5 text-sm font-semibold text-[#111827] hover:bg-[#f3f4f6]"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[40px] rounded-lg border border-[#d1d5db] bg-white px-3.5 text-sm font-semibold text-[#4b5563] hover:text-[#111827]"
              >
                Sign out
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
              <p className="text-sm text-[#4b5563]">Total students</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#111827]">{students.length}</p>
            </div>
            <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
              <p className="text-sm text-[#4b5563]">Active today</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#15803d]">
                {activeTodayCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
              <p className="text-sm text-[#4b5563]">Highest streak</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#1d4ed8]">
                {topStreak} {topStreak === 1 ? "day" : "days"}
              </p>
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 text-sm font-medium text-[#b91c1c]">
              {error}
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-[#e5e7eb] bg-white">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#e5e7eb] bg-[#f8f7f4] text-xs font-semibold uppercase tracking-wide text-[#4b5563]">
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Daily Streak</th>
                  <th className="px-4 py-3">Last Studied</th>
                  <th className="px-4 py-3">Unit 1 Notes</th>
                  <th className="px-4 py-3">Quiz Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e7eb]">
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#4b5563]">
                      No student accounts yet. Students can sign up on the Login page.
                    </td>
                  </tr>
                ) : (
                  students.map((s) => {
                    const h1 = s.progress["history-01"];
                    const notesCount = h1?.notesRead?.length || 0;
                    const attempts = h1?.mcqAttempts || 0;
                    const hits = h1?.mcqHits || 0;
                    const acc = attempts > 0 ? `${Math.round((hits / attempts) * 100)}%` : "—";

                    return (
                      <tr key={s.id} className="hover:bg-[#f9fafb]">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#111827]">{s.displayName}</p>
                          <p className="text-xs text-[#6b7280]">@{s.username}</p>
                        </td>
                        <td className="px-4 py-3.5 font-bold tabular-nums text-[#1d4ed8]">
                          {s.streak} {s.streak === 1 ? "day" : "days"}
                        </td>
                        <td className="px-4 py-3.5 tabular-nums text-[#374151]">
                          {s.lastStudyDate || "Never"}
                        </td>
                        <td className="px-4 py-3.5 tabular-nums text-[#374151]">
                          {notesCount} / 12
                        </td>
                        <td className="px-4 py-3.5 tabular-nums text-[#374151]">{acc}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}

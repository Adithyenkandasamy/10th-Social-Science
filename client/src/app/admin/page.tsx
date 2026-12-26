"use client";

import { useEffect, useState } from "react";
import {
  API_BASE,
  clearAuth,
  fetchAdminStudents,
  getAuth,
  loginUser,
  type AdminStudentRow,
  type AuthSession,
} from "@/lib/auth";
import { PageHeader } from "@/components/PageHeader";

interface AdminUserRow {
  id: number;
  username: string;
  displayName: string;
  role: string;
  isActive: boolean;
}

interface AdminClassRow {
  id: number;
  name: string;
  section: string;
  joinCode: string;
  teacherName: string;
  studentCount: number;
}

interface ChapterSummary {
  id: string;
  subject: string;
  title: string;
  status: string;
  reviewed: boolean;
}

interface AuditLogRow {
  id: number;
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
}

export default function AdminPage() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [tab, setTab] = useState<"streaks" | "users" | "classes" | "content" | "logs">("streaks");
  const [students, setStudents] = useState<AdminStudentRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [classes, setClasses] = useState<AdminClassRow[]>([]);
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function loadAll(token: string) {
    setLoading(true);
    setError("");
    try {
      const [st, us, cl, ch, lg] = await Promise.all([
        fetchAdminStudents(token),
        fetch(`${API_BASE}/admin/users`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
          r.ok ? r.json() : []
        ),
        fetch(`${API_BASE}/admin/classes`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
          r.ok ? r.json() : []
        ),
        fetch(`${API_BASE}/chapters`).then((r) => (r.ok ? r.json() : [])),
        fetch(`${API_BASE}/admin/audit-logs`, { headers: { Authorization: `Bearer ${token}` } }).then((r) =>
          r.ok ? r.json() : []
        ),
      ]);
      setStudents(st);
      setUsers(us);
      setClasses(cl);
      setChapters(ch);
      setLogs(lg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin data.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const auth = getAuth();
    setSession(auth);
    if (auth?.user.role === "admin") {
      void loadAll(auth.token);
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
      await loadAll(next.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  async function toggleUserActive(u: AdminUserRow) {
    if (!session) return;
    await fetch(`${API_BASE}/admin/users/${u.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    await loadAll(session.token);
  }

  async function updateChapterStatus(chapterId: string, status: string) {
    if (!session) return;
    await fetch(`${API_BASE}/admin/chapters/${chapterId}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ status, reviewed: status === "published" || status === "approved" }),
    });
    await loadAll(session.token);
  }

  const today = new Date().toISOString().slice(0, 10);
  const activeTodayCount = students.filter((s) => s.lastStudyDate === today).length;
  const topStreak = students.reduce((max, s) => Math.max(max, s.streak), 0);

  return (
    <main className="space-y-6">
      <PageHeader
        backHref="/"
        backLabel="Home"
        title="Admin Dashboard"
        subtitle="Manage users, classes, chapter publishing, streaks, and audit logs."
      />

      {!session || session.user.role !== "admin" ? (
        <section className="rounded-xl border border-[#e5e7eb] bg-white p-6">
          <h2 className="text-lg font-bold text-[#111827]">Admin Sign In</h2>
          <p className="mt-1 text-sm text-[#4b5563]">
            Sign in with your admin credentials from server/.env.
          </p>

          <form onSubmit={handleAdminLogin} className="mt-4 space-y-4">
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Admin username"
              className="min-h-[48px] w-full rounded-lg border border-[#d1d5db] px-3.5 text-base"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="min-h-[48px] w-full rounded-lg border border-[#d1d5db] px-3.5 text-base"
            />
            {error && <p className="text-sm font-medium text-[#b91c1c]">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] w-full rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white"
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
                onClick={() => void loadAll(session.token)}
                className="min-h-[40px] rounded-lg border border-[#d1d5db] bg-white px-3.5 text-sm font-semibold text-[#111827]"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAuth();
                  setSession(null);
                }}
                className="min-h-[40px] rounded-lg border border-[#d1d5db] bg-white px-3.5 text-sm font-semibold text-[#4b5563]"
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
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#15803d]">{activeTodayCount}</p>
            </div>
            <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
              <p className="text-sm text-[#4b5563]">Highest streak</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#1d4ed8]">{topStreak} days</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#e5e7eb] bg-white p-1.5">
            {(
              [
                ["streaks", "Streaks"],
                ["users", `Users (${users.length})`],
                ["classes", `Classes (${classes.length})`],
                ["content", `Content (${chapters.length})`],
                ["logs", "Audit Logs"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`min-h-[40px] rounded-lg px-3.5 text-sm font-semibold ${
                  tab === id ? "bg-[#1d4ed8] text-white" : "text-[#4b5563]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "streaks" && (
            <div className="overflow-x-auto rounded-xl border border-[#e5e7eb] bg-white">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#f8f7f4] text-xs font-semibold uppercase text-[#4b5563]">
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Streak</th>
                    <th className="px-4 py-3">Last Studied</th>
                    <th className="px-4 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e7eb]">
                  {students.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-semibold text-[#111827]">{s.displayName}</td>
                      <td className="px-4 py-3 font-bold tabular-nums text-[#1d4ed8]">{s.streak} days</td>
                      <td className="px-4 py-3 tabular-nums">{s.lastStudyDate || "Never"}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {s.progress["history-01"]?.notesRead?.length || 0} / 12
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "users" && (
            <div className="overflow-x-auto rounded-xl border border-[#e5e7eb] bg-white">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#f8f7f4] text-xs font-semibold uppercase text-[#4b5563]">
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e7eb]">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#111827]">{u.displayName}</p>
                        <p className="text-xs text-[#6b7280]">@{u.username}</p>
                      </td>
                      <td className="px-4 py-3 capitalize">{u.role}</td>
                      <td className="px-4 py-3">{u.isActive ? "Active" : "Disabled"}</td>
                      <td className="px-4 py-3">
                        {u.role !== "admin" && (
                          <button
                            type="button"
                            onClick={() => void toggleUserActive(u)}
                            className="rounded-md border border-[#d1d5db] px-3 py-1 text-xs font-semibold text-[#111827]"
                          >
                            {u.isActive ? "Disable" : "Enable"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "classes" && (
            <div className="overflow-x-auto rounded-xl border border-[#e5e7eb] bg-white">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#f8f7f4] text-xs font-semibold uppercase text-[#4b5563]">
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Teacher</th>
                    <th className="px-4 py-3">Join Code</th>
                    <th className="px-4 py-3">Students</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e7eb]">
                  {classes.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-semibold">
                        Class {c.name}
                        {c.section ? `-${c.section}` : ""}
                      </td>
                      <td className="px-4 py-3">{c.teacherName}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[#1d4ed8]">{c.joinCode}</td>
                      <td className="px-4 py-3 tabular-nums">{c.studentCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "content" && (
            <div className="space-y-3">
              {chapters.map((ch) => (
                <div
                  key={ch.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5e7eb] bg-white p-4"
                >
                  <div>
                    <p className="font-bold text-[#111827]">{ch.title}</p>
                    <p className="text-sm text-[#4b5563]">
                      {ch.id} · Status: <span className="font-semibold">{ch.status}</span> · Reviewed:{" "}
                      {ch.reviewed ? "Yes" : "No"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void updateChapterStatus(ch.id, "published")}
                      className="min-h-[38px] rounded-lg bg-[#15803d] px-3 text-xs font-semibold text-white"
                    >
                      Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateChapterStatus(ch.id, "in_review")}
                      className="min-h-[38px] rounded-lg border border-[#d1d5db] bg-white px-3 text-xs font-semibold text-[#111827]"
                    >
                      Unpublish (In review)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "logs" && (
            <div className="divide-y divide-[#e5e7eb] rounded-xl border border-[#e5e7eb] bg-white">
              {logs.length === 0 ? (
                <p className="p-5 text-sm text-[#4b5563]">No audit events yet.</p>
              ) : (
                logs.map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                    <div>
                      <span className="font-semibold text-[#111827]">{l.actor}</span>{" "}
                      <span className="text-[#4b5563]">{l.action}</span>{" "}
                      <span className="font-mono text-xs text-[#1d4ed8]">
                        {l.targetType}:{l.targetId}
                      </span>
                    </div>
                    <span className="text-xs tabular-nums text-[#6b7280]">{l.createdAt}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

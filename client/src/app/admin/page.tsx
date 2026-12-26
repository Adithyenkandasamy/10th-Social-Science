"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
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
  loginCode?: string | null;
  parentConsent?: boolean;
  failedPinAttempts?: number;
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
  const [tab, setTab] = useState<"streaks" | "users" | "content" | "logs">("users");
  const [students, setStudents] = useState<AdminStudentRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [previewJson, setPreviewJson] = useState<string>("");

  // Create student & CSV state
  const [newName, setNewName] = useState("");
  const [newSchool, setNewSchool] = useState("");
  const [newConsent, setNewConsent] = useState(true);
  const [csvText, setCsvText] = useState("");
  const [createdNotice, setCreatedNotice] = useState("");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function loadAll(token: string) {
    setLoading(true);
    setError("");
    try {
      const [st, usRes, chRes, lgRes] = await Promise.all([
        fetchAdminStudents(token),
        apiFetch("/admin/users", { headers: { Authorization: `Bearer ${token}` } }),
        apiFetch("/admin/chapters", { headers: { Authorization: `Bearer ${token}` } }),
        apiFetch("/admin/audit-logs", { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      setStudents(st);
      setUsers(usRes.ok ? await usRes.json() : []);
      setChapters(chRes.ok ? await chRes.json() : []);
      setLogs(lgRes.ok ? await lgRes.json() : []);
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

  async function handleCreateStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!session || !newName.trim()) return;
    setCreatedNotice("");
    setError("");
    try {
      const res = await apiFetch("/admin/students", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          displayName: newName.trim(),
          schoolName: newSchool.trim() || "Not added yet",
          parentConsent: newConsent,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not create student.");
      setCreatedNotice(
        `Created ${data.student.displayName} — Login Code: ${data.loginCode}, PIN: ${data.pin}`
      );
      setNewName("");
      setNewSchool("");
      await loadAll(session.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error creating student.");
    }
  }

  async function handleCsvImport(e: React.FormEvent) {
    e.preventDefault();
    if (!session || !csvText.trim()) return;
    setCreatedNotice("");
    setError("");
    try {
      const res = await apiFetch("/admin/students/csv", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "CSV import failed.");
      const summary = (data.created as Array<{ displayName: string; loginCode: string; pin: string }>)
        .map((c) => `${c.displayName}: ${c.loginCode} / ${c.pin}`)
        .join(" | ");
      setCreatedNotice(`Imported ${data.created.length} students: ${summary}`);
      setCsvText("");
      await loadAll(session.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV import failed.");
    }
  }

  async function handleResetPin(userId: number) {
    if (!session) return;
    const res = await apiFetch(`/admin/students/${userId}/reset-pin`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (res.ok) {
      setCreatedNotice(`Reset PIN for ${data.student.displayName}: new PIN is ${data.pin}`);
      await loadAll(session.token);
    }
  }

  async function handleToggleConsent(u: AdminUserRow) {
    if (!session) return;
    await apiFetch(`/admin/students/${u.id}/consent`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ parentConsent: !u.parentConsent }),
    });
    await loadAll(session.token);
  }

  async function toggleUserActive(u: AdminUserRow) {
    if (!session) return;
    await apiFetch(`/admin/users/${u.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    await loadAll(session.token);
  }

  async function previewChapter(chapterId: string) {
    if (!session) return;
    const res = await apiFetch(`/admin/chapters/${chapterId}`, {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    if (res.ok) {
      const data = await res.json();
      setPreviewJson(JSON.stringify(data, null, 2).slice(0, 2500));
    }
  }

  async function updateChapterStatus(chapterId: string, status: string) {
    if (!session) return;
    await apiFetch(`/admin/chapters/${chapterId}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({ status }),
    });
    await loadAll(session.token);
  }

  return (
    <main className="space-y-6">
      <PageHeader
        backHref="/social-science"
        backLabel="Home"
        title="Admin Dashboard"
        subtitle="Manage student accounts, PINs, parent consent, chapter publishing, and audit logs."
      />

      {!session || session.user.role !== "admin" ? (
        <section className="rounded-xl border border-[#e5e7eb] bg-white p-6">
          <h2 className="text-lg font-bold text-[#17233C]">Admin Sign In</h2>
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
              className="min-h-[48px] w-full rounded-lg bg-[#2447B5] px-5 text-base font-semibold text-white"
            >
              {loading ? "Signing in..." : "Sign in as Admin"}
            </button>
          </form>
        </section>
      ) : (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[#4b5563]">
              Signed in as <span className="font-semibold text-[#17233C]">{session.user.username}</span>
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void loadAll(session.token)}
                className="min-h-[40px] rounded-lg border border-[#d1d5db] bg-white px-3.5 text-sm font-semibold text-[#17233C]"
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

          {createdNotice && (
            <div className="rounded-xl border border-[#86efac] bg-[#f0fdf4] p-4 text-sm font-semibold text-[#15803d]">
              {createdNotice}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-4 text-sm font-medium text-[#b91c1c]">
              {error}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#e5e7eb] bg-white p-1.5">
            {(
              [
                ["users", `Students & Users (${users.length})`],
                ["streaks", `Streaks (${students.length})`],
                ["content", `Chapters (${chapters.length})`],
                ["logs", "Audit Logs"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`min-h-[44px] rounded-lg px-3.5 text-sm font-semibold ${
                  tab === id ? "bg-[#2447B5] text-white" : "text-[#4b5563]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "users" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <form
                  onSubmit={handleCreateStudent}
                  className="space-y-3 rounded-xl border border-[#e5e7eb] bg-white p-5"
                >
                  <h2 className="text-base font-bold text-[#17233C]">Create One Student</h2>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Student name"
                    className="min-h-[44px] w-full rounded-lg border border-[#d1d5db] px-3 text-sm"
                  />
                  <input
                    type="text"
                    value={newSchool}
                    onChange={(e) => setNewSchool(e.target.value)}
                    placeholder="School name (optional)"
                    className="min-h-[44px] w-full rounded-lg border border-[#d1d5db] px-3 text-sm"
                  />
                  <label className="flex items-center gap-2 text-sm text-[#17233C]">
                    <input
                      type="checkbox"
                      checked={newConsent}
                      onChange={(e) => setNewConsent(e.target.checked)}
                      className="h-4 w-4 accent-[#2447B5]"
                    />
                    Parent consent recorded
                  </label>
                  <button
                    type="submit"
                    className="min-h-[44px] w-full rounded-lg bg-[#2447B5] px-4 text-sm font-semibold text-white"
                  >
                    Create Student + PIN
                  </button>
                </form>

                <form
                  onSubmit={handleCsvImport}
                  className="space-y-3 rounded-xl border border-[#e5e7eb] bg-white p-5"
                >
                  <h2 className="text-base font-bold text-[#17233C]">Bulk Import (CSV)</h2>
                  <textarea
                    rows={4}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder={"name,school,consent\nArun,GHS Madurai,yes\nPriya,GHS Trichy,no"}
                    className="w-full rounded-lg border border-[#d1d5db] p-3 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] w-full rounded-lg border border-[#2447B5] bg-white px-4 text-sm font-semibold text-[#2447B5]"
                  >
                    Import CSV
                  </button>
                </form>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#e5e7eb] bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#e5e7eb] bg-[#F7F9FC] text-xs font-semibold uppercase text-[#4b5563]">
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Consent</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5e7eb]">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#17233C]">{u.displayName}</p>
                          <p className="text-xs text-[#6b7280]">
                            @{u.username} · {u.role} · {u.isActive ? "Active" : "Disabled"}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-bold text-[#2447B5]">
                          {u.loginCode || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => void handleToggleConsent(u)}
                            className="rounded border border-[#d1d5db] px-2.5 py-1 text-xs font-semibold"
                          >
                            {u.parentConsent ? "Yes ✓" : "No"}
                          </button>
                        </td>
                        <td className="px-4 py-3 space-x-2">
                          {u.role === "student" && (
                            <button
                              type="button"
                              onClick={() => void handleResetPin(u.id)}
                              className="rounded border border-[#d1d5db] px-2.5 py-1 text-xs font-semibold text-[#2447B5]"
                            >
                              Reset PIN
                            </button>
                          )}
                          {u.role !== "admin" && (
                            <button
                              type="button"
                              onClick={() => void toggleUserActive(u)}
                              className="rounded border border-[#d1d5db] px-2.5 py-1 text-xs font-semibold text-[#17233C]"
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
            </div>
          )}

          {tab === "streaks" && (
            <div className="overflow-x-auto rounded-xl border border-[#e5e7eb] bg-white">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#F7F9FC] text-xs font-semibold uppercase text-[#4b5563]">
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Streak</th>
                    <th className="px-4 py-3">Last Studied</th>
                    <th className="px-4 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e7eb]">
                  {students.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-semibold text-[#17233C]">{s.displayName}</td>
                      <td className="px-4 py-3 font-bold tabular-nums text-[#2447B5]">{s.streak} days</td>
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

          {tab === "content" && (
            <div className="space-y-4">
              {chapters.map((ch) => (
                <div
                  key={ch.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5e7eb] bg-white p-4"
                >
                  <div>
                    <p className="font-bold text-[#17233C]">{ch.title}</p>
                    <p className="text-sm text-[#4b5563]">
                      {ch.id} · Status: <span className="font-semibold">{ch.status}</span> · Reviewed:{" "}
                      {ch.reviewed ? "Yes" : "No (owner checks manually)"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void previewChapter(ch.id)}
                      className="min-h-[40px] rounded-lg border border-[#d1d5db] bg-white px-3 text-xs font-semibold text-[#17233C]"
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateChapterStatus(ch.id, "published")}
                      className="min-h-[40px] rounded-lg bg-[#15803d] px-3 text-xs font-semibold text-white"
                    >
                      Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateChapterStatus(ch.id, "in_review")}
                      className="min-h-[40px] rounded-lg border border-[#d1d5db] bg-white px-3 text-xs font-semibold text-[#17233C]"
                    >
                      Unpublish
                    </button>
                  </div>
                </div>
              ))}
              {previewJson && (
                <pre className="max-h-80 overflow-auto rounded-xl border border-[#e5e7eb] bg-white p-4 text-xs">
                  {previewJson}
                </pre>
              )}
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
                      <span className="font-semibold text-[#17233C]">{l.actor}</span>{" "}
                      <span className="text-[#4b5563]">{l.action}</span>{" "}
                      <span className="font-mono text-xs text-[#2447B5]">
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

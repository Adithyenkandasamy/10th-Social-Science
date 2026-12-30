"use client";

import * as React from "react";
import { Coins, Flame, Search, ShieldCheck, Users } from "lucide-react";
import { useAuth } from "@/components/auth-context";
import {
  fetchAdminDashboard,
  fetchAdminStudents,
  type AdminDashboard,
  type AdminStudentSummary,
} from "@/lib/api";

export default function AdminPage() {
  const { user } = useAuth();
  const [dashboard, setDashboard] = React.useState<AdminDashboard | null>(null);
  const [students, setStudents] = React.useState<AdminStudentSummary[]>([]);
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [inactiveOnly, setInactiveOnly] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(id);
  }, [search]);

  React.useEffect(() => {
    if (user?.role !== "admin") return;
    let active = true;
    fetchAdminDashboard()
      .then((dash) => {
        if (active) setDashboard(dash);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load admin dashboard.");
      });
    return () => {
      active = false;
    };
  }, [user?.role]);

  React.useEffect(() => {
    if (user?.role !== "admin") return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchAdminStudents(debouncedSearch, inactiveOnly)
      .then((list) => {
        if (active) setStudents(list);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load students.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.role, debouncedSearch, inactiveOnly]);

  if (user?.role !== "admin") {
    return (
      <div className="rounded-2xl border border-[#E2E7F3] bg-white p-8">
        <h1 className="text-xl font-bold text-[#1E2A4A]">Admin access required</h1>
        <p className="mt-1 text-sm text-[#5B6785]">
          Only the configured admin account can view student progress.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex items-center justify-between rounded-2xl border border-[#E2E7F3] bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF0FA] text-[#4F46E5]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#1E2A4A]">Students Overview (View Only)</h1>
            <p className="text-sm text-[#5B6785]">
              Monitor student completion, points, daily activity, and streaks.
            </p>
          </div>
        </div>
      </section>

      {dashboard && (
        <div className="grid grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#E2E7F3] bg-white p-5">
            <p className="text-xs font-bold uppercase text-[#5B6785]">Total Students</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-[#1E2A4A]">
              {dashboard.total_students}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E2E7F3] bg-white p-5">
            <p className="text-xs font-bold uppercase text-[#5B6785]">Active Today</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-[#16A34A]">
              {dashboard.active_today}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E2E7F3] bg-white p-5">
            <p className="text-xs font-bold uppercase text-[#5B6785]">Avg Completion</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-[#4F46E5]">
              {dashboard.average_completion_pct}%
            </p>
          </div>
          <div className="rounded-2xl border border-[#E2E7F3] bg-white p-5">
            <p className="text-xs font-bold uppercase text-[#5B6785]">Inactive 3+ Days</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-[#E5484D]">
              {dashboard.inactive_3_plus_count}
            </p>
          </div>
        </div>
      )}

      <section className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#5B6785]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student name, email, or school..."
              className="h-10 w-full rounded-xl border border-[#D4DCEB] bg-[#F7F8FC] pl-10 pr-4 text-sm text-[#1E2A4A] outline-none focus:border-[#4F46E5]"
            />
          </div>

          <button
            type="button"
            onClick={() => setInactiveOnly((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold ${
              inactiveOnly
                ? "border-[#E5484D] bg-[#FEF2F2] text-[#E5484D]"
                : "border-[#E2E7F3] bg-[#F7F8FC] text-[#5B6785]"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Inactive 3+ days only
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm font-semibold text-[#E5484D]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="h-40 animate-pulse rounded-xl bg-[#EFF2F9]" />
        ) : students.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#5B6785]">No matching students found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E7F3] text-xs font-bold uppercase text-[#5B6785]">
                  <th className="py-3 pr-4">Student</th>
                  <th className="py-3 pr-4">School</th>
                  <th className="py-3 pr-4">Points</th>
                  <th className="py-3 pr-4">Streak</th>
                  <th className="py-3 pr-4">Completion</th>
                  <th className="py-3 pr-4">Today</th>
                  <th className="py-3">Last Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E7F3]">
                {students.map((st) => (
                  <tr key={st.id} className="hover:bg-[#F7F8FC]">
                    <td className="py-3.5 pr-4">
                      <p className="font-bold text-[#1E2A4A]">{st.name}</p>
                      <p className="text-xs text-[#5B6785]">{st.email}</p>
                    </td>
                    <td className="py-3.5 pr-4 text-[#475569]">{st.school || "—"}</td>
                    <td className="py-3.5 pr-4 font-bold tabular-nums text-[#B45309]">
                      <span className="inline-flex items-center gap-1">
                        <Coins className="h-3.5 w-3.5 text-[#F59E0B]" />
                        {st.points}
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 font-bold tabular-nums text-[#1E2A4A]">
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-3.5 w-3.5 text-[#F59E0B]" />
                        {st.streak_days}d
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 font-bold tabular-nums text-[#4F46E5]">
                      {st.overall_completion_pct}%
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#5B6785]">
                      {st.today_questions} q · {st.today_minutes} min
                    </td>
                    <td className="py-3.5 text-xs">
                      <span
                        className={
                          st.inactive_3_plus_days
                            ? "font-semibold text-[#E5484D]"
                            : "text-[#5B6785]"
                        }
                      >
                        {st.last_active_date || "Never"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

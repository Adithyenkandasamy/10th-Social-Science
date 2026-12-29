"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Coins,
  Compass,
  Flame,
  Globe2,
  Home,
  Landmark,
  LogOut,
  MapPin,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/home", label: "Home", icon: Home, accent: "#4F46E5" },
  { href: "/subjects/history", label: "History", icon: Landmark, accent: "#B45309" },
  { href: "/subjects/geography", label: "Geography", icon: Globe2, accent: "#0F766E" },
  { href: "/subjects/civics", label: "Civics", icon: BookOpen, accent: "#2563EB" },
  { href: "/subjects/economics", label: "Economics", icon: TrendingUp, accent: "#7C3AED" },
  { href: "/test", label: "Test", icon: ClipboardCheck, accent: "#4F46E5" },
  { href: "/timeline", label: "Timeline", icon: CalendarClock, accent: "#B45309" },
  { href: "/map", label: "Map", icon: MapPin, accent: "#0F766E" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, points, streakDays, signOut } = useAuth();

  async function handleSignOut() {
    await signOut();
    router.replace("/");
  }

  return (
    <div className="flex min-h-screen bg-[#F7F8FC] text-[#1E2A4A]">
      {/* Fixed Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-[#E2E7F3] bg-white">
        <div className="flex h-16 items-center gap-3 border-b border-[#E2E7F3] px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4F46E5] text-white">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight text-[#1E2A4A]">10th Social Science</p>
            <p className="text-[11px] font-medium text-[#5B6785]">Tamil Nadu Board</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== "/home" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors",
                  active
                    ? "bg-[#EEF0FA] text-[#4F46E5]"
                    : "text-[#475569] hover:bg-[#F7F8FC] hover:text-[#1E2A4A]",
                )}
              >
                <Icon
                  className="h-4.5 w-4.5 shrink-0"
                  style={{ color: active ? "#4F46E5" : item.accent }}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {user?.role === "admin" && (
            <Link
              href="/admin"
              className={cn(
                "mt-2 flex items-center gap-3 rounded-xl border border-[#E2E7F3] px-3.5 py-2.5 text-sm font-semibold transition-colors",
                pathname.startsWith("/admin")
                  ? "bg-[#EEF0FA] text-[#4F46E5]"
                  : "text-[#475569] hover:bg-[#F7F8FC]",
              )}
            >
              <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-[#4F46E5]" />
              <span>Admin</span>
            </Link>
          )}
        </nav>

        <div className="border-t border-[#E2E7F3] p-3">
          {user && (
            <div className="mb-2.5 rounded-xl bg-[#F7F8FC] px-3.5 py-2.5">
              <p className="truncate text-sm font-semibold text-[#1E2A4A]">{user.name}</p>
              <p className="truncate text-xs text-[#5B6785]">{user.school || user.email}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[#5B6785] transition-colors hover:bg-[#FEE2E2]/50 hover:text-[#E5484D]"
          >
            <LogOut className="h-4.5 w-4.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Desktop Area */}
      <div className="flex flex-1 flex-col pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#E2E7F3] bg-white/95 px-8 backdrop-blur">
          <div className="text-sm font-medium text-[#5B6785]">
            Class 10 · Calm Step-by-Step Study Workspace
          </div>

          <div className="flex items-center gap-4">
            <div
              className="flex items-center gap-2 rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-1.5 text-sm font-bold text-[#B45309]"
              title="Daily study streak"
            >
              <Flame className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />
              <span className="tabular-nums">{streakDays}</span>
              <span className="text-xs font-semibold">day streak</span>
            </div>

            <div
              id="top-points-counter"
              className="flex items-center gap-2 rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-4 py-1.5 text-sm font-bold text-[#B45309]"
              title="Total earned points"
            >
              <Coins className="h-4 w-4 text-[#F59E0B]" />
              <span className="tabular-nums text-[#1E2A4A]">{points}</span>
              <span className="text-xs font-semibold text-[#B45309]">pts</span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-8 py-8">{children}</main>
      </div>
    </div>
  );
}

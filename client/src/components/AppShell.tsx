"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { PwaBar } from "@/components/PwaBar";

type NavIconName =
  | "home"
  | "book"
  | "history"
  | "globe"
  | "landmark"
  | "chart"
  | "revise"
  | "award"
  | "user"
  | "learn"
  | "play";

function NavIcon({ name, className = "h-4 w-4" }: { name: NavIconName; className?: string }) {
  switch (name) {
    case "home":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
        </svg>
      );
    case "history":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "globe":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
      );
    case "landmark":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <path d="M3 21h18M4 10h16M12 3l9 5H3l9-5zM6 10v8M10 10v8M14 10v8M18 10v8" />
        </svg>
      );
    case "chart":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <path d="M4 20h16M7 16v-5M12 16V7M17 16v-8" />
        </svg>
      );
    case "revise":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <path d="M3 12a9 9 0 0 1 15.3-6.4L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.3 6.4L3 16M3 21v-5h5" />
        </svg>
      );
    case "award":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <circle cx="12" cy="9" r="5" />
          <path d="M9 13.5 7.5 21l4.5-2.5L16.5 21 15 13.5" />
        </svg>
      );
    case "user":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20a8 8 0 0 1 16 0" />
        </svg>
      );
    case "learn":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" />
        </svg>
      );
    case "play":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <polygon points="6 4 20 12 6 20 6 4" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M8 9h8M8 13h6" />
        </svg>
      );
  }
}

const SIDEBAR_LINKS: Array<{ label: string; href: string; icon: NavIconName; accent?: string }> = [
  { label: "Home", href: "/social-science", icon: "home" },
  { label: "Social Science", href: "/social-science", icon: "book" },
  { label: "History", href: "/subject/history", icon: "history", accent: "text-[#c2410c]" },
  { label: "Geography", href: "/subject/geography", icon: "globe", accent: "text-[#15803d]" },
  { label: "Civics", href: "/subject/civics", icon: "landmark", accent: "text-[#7e22ce]" },
  { label: "Economics", href: "/subject/economics", icon: "chart", accent: "text-[#1d4ed8]" },
  { label: "Revise", href: "/chapter/history-01/revise", icon: "revise" },
  { label: "Badges", href: "/social-science#badges", icon: "award" },
  { label: "Profile", href: "/login", icon: "user" },
];

const MOBILE_TABS: Array<{ label: string; href: string; icon: NavIconName }> = [
  { label: "Home", href: "/social-science", icon: "home" },
  { label: "Learn", href: "/chapter/history-01/learn", icon: "learn" },
  { label: "Practise", href: "/chapter/history-01/play", icon: "play" },
  { label: "Revise", href: "/chapter/history-01/revise", icon: "revise" },
  { label: "Profile", href: "/login", icon: "user" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [tabletMenuOpen, setTabletMenuOpen] = useState(false);

  const isFocusedShell =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/auth");

  if (isFocusedShell) {
    return (
      <div className="mx-auto min-h-screen max-w-3xl overflow-x-hidden px-4 py-5 sm:px-6 sm:py-8">
        <PwaBar />
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden lg:flex">
      {/* Laptop Left Sidebar (1024px+) — Student only, no Admin link */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#e5e7eb] lg:bg-white lg:p-5"
      >
        <Link href="/social-science" className="mb-6 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#1d4ed8] to-[#2563eb] text-sm font-bold text-white shadow-sm">
            10
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1d4ed8]">
              Samacheer Kalvi
            </p>
            <p className="text-base font-bold text-[#111827]">Social Science</p>
          </div>
        </Link>

        <nav className="flex-1 space-y-1">
          {SIDEBAR_LINKS.map((item) => {
            const active =
              item.href === "/social-science"
                ? pathname === "/" || (pathname === "/social-science" && item.label === "Home")
                : pathname === item.href ||
                  (item.href !== "/" &&
                    pathname.startsWith(item.href.split("#")[0]) &&
                    !item.href.includes("#"));

            return (
              <Link
                key={item.label}
                href={item.href}
                className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition-all ${
                  active
                    ? "bg-[#eff6ff] text-[#1d4ed8]"
                    : "text-[#374151] hover:bg-[#f8f7f4] hover:text-[#111827]"
                }`}
              >
                <NavIcon
                  name={item.icon}
                  className={`h-4 w-4 ${active ? "text-[#1d4ed8]" : item.accent || "text-[#6b7280]"}`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="rounded-xl border border-[#e5e7eb] bg-[#f8f7f4] p-3.5 text-xs text-[#4b5563]">
          <p className="font-semibold text-[#111827]">Class 10 · English Medium</p>
          <p className="mt-0.5">Daily steady practice builds top marks.</p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 pb-24 md:pb-10">
        {/* Compact Mobile Top Bar (0–767px) */}
        <div className="flex items-center justify-between border-b border-[#e5e7eb] bg-white px-4 py-2.5 md:hidden">
          <Link href="/social-science" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1d4ed8] text-xs font-bold text-white">
              10
            </span>
            <span className="text-sm font-bold text-[#111827]">Samacheer Social</span>
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-[36px] items-center rounded-lg border border-[#e5e7eb] bg-[#f8f7f4] px-3 text-xs font-semibold text-[#111827]"
          >
            Profile
          </Link>
        </div>

        {/* Tablet Collapsible Top Nav (768px–1023px) */}
        <div className="hidden border-b border-[#e5e7eb] bg-white px-6 py-3 md:flex md:items-center md:justify-between lg:hidden">
          <Link href="/social-science" className="flex items-center gap-2.5 text-base font-bold text-[#111827]">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1d4ed8] text-xs font-bold text-white">
              10
            </span>
            <span>Class 10 Social Science</span>
          </Link>
          <button
            type="button"
            onClick={() => setTabletMenuOpen((prev) => !prev)}
            aria-expanded={tabletMenuOpen}
            className="min-h-[44px] rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#111827]"
          >
            {tabletMenuOpen ? "Close menu" : "Menu"}
          </button>
        </div>

        {tabletMenuOpen && (
          <nav
            aria-label="Tablet navigation"
            className="hidden border-b border-[#e5e7eb] bg-white px-6 py-3 md:flex md:flex-wrap md:gap-2 lg:hidden"
          >
            {SIDEBAR_LINKS.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setTabletMenuOpen(false)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#e5e7eb] px-3.5 text-sm font-semibold text-[#111827] hover:bg-[#f3f4f6]"
              >
                <NavIcon name={item.icon} className="h-4 w-4 text-[#1d4ed8]" />
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
        )}

        <div className="mx-auto max-w-[1160px] px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
          <PwaBar />
          {children}
        </div>
      </div>

      {/* Mobile Sticky Bottom Navigation (0–767px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#e5e7eb] bg-white md:hidden"
      >
        {MOBILE_TABS.map((tab) => {
          const isActive =
            tab.href === "/social-science"
              ? pathname === "/" || pathname === "/social-science"
              : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.label}
              href={tab.href}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold ${
                isActive ? "bg-[#eff6ff] text-[#1d4ed8]" : "text-[#4b5563]"
              }`}
            >
              <NavIcon name={tab.icon} className="h-4 w-4" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

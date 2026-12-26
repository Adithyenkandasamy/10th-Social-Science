"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { PwaBar } from "@/components/PwaBar";

const MAIN_NAV = [
  { label: "Home", href: "/social-science", icon: "⌂" },
  { label: "Topics", href: "/subject/history", icon: "▦" },
  { label: "Me", href: "/me", icon: "☺" },
];

const CHAPTER_NAV = [
  { label: "Overview", href: "/chapter/history-01" },
  { label: "1. Learn", href: "/chapter/history-01/learn" },
  { label: "2. Remember", href: "/chapter/history-01/remember" },
  { label: "3. Play", href: "/chapter/history-01/play" },
  { label: "4. Write", href: "/chapter/history-01/write" },
  { label: "5-Min Daily", href: "/chapter/history-01/daily" },
  { label: "Revise", href: "/chapter/history-01/revise" },
];

const MOBILE_TABS = [
  { label: "Home", href: "/social-science", icon: "⌂" },
  { label: "Learn", href: "/chapter/history-01/learn", icon: "▤" },
  { label: "Practice", href: "/chapter/history-01/play", icon: "▶" },
  { label: "Me", href: "/me", icon: "☺" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const isFocusedShell =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/auth");

  if (isFocusedShell) {
    return (
      <div className="mx-auto min-h-screen max-w-3xl overflow-x-hidden px-4 py-6 sm:px-6">
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F7F9FC] text-[#17233C] lg:flex">
      {/* Clean Laptop Sidebar (1024px+) */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#e5e7eb] lg:bg-white lg:px-4 lg:py-6"
      >
        <Link href="/social-science" className="mb-6 block px-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4f46e5]">
            Class 10 · Social Science
          </p>
          <p className="mt-0.5 text-base font-bold text-[#111827]">Samacheer Kalvi</p>
        </Link>

        <nav className="flex-1 space-y-6">
          <div className="space-y-1">
            {MAIN_NAV.map((item) => {
              const active =
                item.href === "/social-science"
                  ? pathname === "/" || pathname === "/social-science"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-h-[38px] items-center rounded-lg px-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#eef2ff] font-semibold text-[#2447B5]"
                      : "text-[#374151] hover:bg-[#f3f4f6] hover:text-[#17233C]"
                  }`}
                >
                  <span className="mr-2 text-base leading-none text-[#2447B5]" aria-hidden="true">
                    {item.icon}
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div>
            <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6b7280]">
              History · Unit 1
            </p>
            <div className="space-y-0.5">
              {CHAPTER_NAV.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex min-h-[36px] items-center rounded-lg px-2.5 text-sm transition-colors ${
                      active
                        ? "bg-[#eef2ff] font-semibold text-[#2447B5]"
                        : "text-[#4b5563] hover:bg-[#f3f4f6] hover:text-[#17233C]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="border-t border-[#e5e7eb] pt-3">
          <PwaBar />
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 pb-20 md:pb-10">
        {/* Mobile & Tablet Top Bar (< 1024px) */}
        <div className="flex items-center justify-between border-b border-[#e5e7eb] bg-white px-4 py-2.5 lg:hidden">
          <Link href="/social-science" className="text-sm font-bold text-[#111827]">
            Class 10 Social Science
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label="Toggle navigation menu"
            className="inline-flex min-h-[40px] items-center rounded-lg border border-[#e5e7eb] px-3 text-xs font-semibold text-[#111827]"
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>

        {menuOpen && (
          <nav
            aria-label="Mobile and tablet menu"
            className="border-b border-[#e5e7eb] bg-white px-4 py-3 lg:hidden"
          >
            <div className="grid grid-cols-2 gap-2">
              {[...MAIN_NAV, ...CHAPTER_NAV].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[44px] items-center rounded-lg border border-[#e5e7eb] px-3 text-sm font-medium text-[#17233C]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </nav>
        )}

        <div className="mx-auto max-w-[1040px] px-4 py-6 sm:px-8 lg:py-10">{children}</div>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-[#e5e7eb] bg-white md:hidden"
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
              className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                isActive ? "bg-[#eef2ff] text-[#2447B5]" : "text-[#4b5563]"
              }`}
            >
                <span className="text-base leading-none" aria-hidden="true">
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

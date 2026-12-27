"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  CalendarClock,
  Eye,
  FileText,
  Globe2,
  Landmark,
  LayoutDashboard,
  LogOut,
  MapPinned,
  Menu,
  Scale,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { getSubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  subjectSlug?: "history" | "geography" | "civics" | "economics";
  activeMatch?: boolean;
}

const PRIMARY_NAV: NavItem[] = [
  { label: "Overview", href: "/overview", icon: LayoutDashboard },
  { label: "History", href: "/subjects/history", icon: Landmark, subjectSlug: "history" },
  { label: "Geography", href: "/subjects/geography", icon: Globe2, subjectSlug: "geography" },
  { label: "Civics", href: "/subjects/civics", icon: Scale, subjectSlug: "civics" },
  { label: "Economics", href: "/subjects/economics", icon: TrendingUp, subjectSlug: "economics" },
];

const TOOLS_NAV: NavItem[] = [
  { label: "Timeline", href: "/timeline", icon: CalendarClock },
  { label: "Maps", href: "/maps", icon: MapPinned },
  { label: "Old Questions", href: "/old-questions", icon: FileText },
];

function SidebarContent({
  pathname,
  adminView,
  onNavigate,
}: {
  pathname: string;
  adminView: string;
  onNavigate?: () => void;
}) {
  const { user, logout } = useAuth();
  const [signingOut, setSigningOut] = React.useState(false);
  const [logoutError, setLogoutError] = React.useState<string | null>(null);
  const isAdmin = user?.role === "admin";
  const inAdminWorkspace = isAdmin && pathname.startsWith("/admin");

  async function handleLogout() {
    setLogoutError(null);
    setSigningOut(true);
    try {
      await logout();
      onNavigate?.();
      window.location.replace("/");
    } catch {
      setLogoutError("Could not sign out. Check that the backend server is running and try again.");
      setSigningOut(false);
    }
  }

  const renderItem = (item: NavItem) => {
    const active =
      item.activeMatch !== undefined
        ? item.activeMatch
        : pathname === item.href || pathname.startsWith(`${item.href}/`);
    const Icon = item.icon;
    const theme = item.subjectSlug ? getSubjectTheme(item.subjectSlug) : null;

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium transition-colors",
          active
            ? "bg-muted text-foreground font-semibold"
            : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
        )}
      >
        <span
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
            theme && active ? theme.softBgClass : "bg-transparent",
          )}
        >
          <Icon className={cn("h-4 w-4", theme ? theme.textClass : "")} />
        </span>
        <span className="flex-1 truncate">{item.label}</span>
        {theme && (
          <span
            aria-hidden="true"
            className={cn(
              "h-2 w-2 rounded-full transition-opacity",
              theme.dotClass,
              active ? "opacity-100" : "opacity-60 group-hover:opacity-100",
            )}
          />
        )}
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2 pt-1">
          <Link
            href={isAdmin ? "/admin" : "/overview"}
            onClick={onNavigate}
            className="flex items-center gap-2.5 text-foreground"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background">
              {inAdminWorkspace ? <ShieldCheck className="h-4 w-4 text-primary" /> : <BookOpen className="h-4 w-4" />}
            </span>
            <div className="leading-tight">
              <p className="text-[15px] font-bold tracking-tight">
                {inAdminWorkspace ? "Student Overview" : "Social Science"}
              </p>
              <p className="text-xs text-muted-foreground">
                {inAdminWorkspace ? "10th TN · View only" : "Class 10 · TN"}
              </p>
            </div>
          </Link>
          <div className="hidden lg:block">
            <ThemeToggle />
          </div>
        </div>

        {inAdminWorkspace ? (
          <nav aria-label="Admin navigation" className="space-y-5">
            <div className="space-y-1">
              <p className="px-3.5 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Overview
              </p>
              {renderItem({
                label: "Dashboard",
                href: "/admin",
                icon: LayoutDashboard,
                activeMatch: adminView === "dashboard",
              })}
              {renderItem({
                label: "Students & Progress",
                href: "/admin?view=students",
                icon: Users,
                activeMatch: adminView === "students",
              })}
            </div>

            <div className="space-y-1">
              <p className="px-3.5 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Preview
              </p>
              {renderItem({
                label: "Student App View",
                href: "/overview",
                icon: Eye,
                activeMatch: false,
              })}
            </div>
          </nav>
        ) : (
          <nav aria-label="Primary study navigation" className="space-y-5">
            <div className="space-y-1">
              <p className="px-3.5 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Study
              </p>
              {PRIMARY_NAV.map(renderItem)}
            </div>

            <div className="space-y-1">
              <p className="px-3.5 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Reference
              </p>
              {TOOLS_NAV.map(renderItem)}
            </div>

            {isAdmin && (
              <div className="space-y-1">
                <p className="px-3.5 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Admin
                </p>
                {renderItem({ label: "Student Overview", href: "/admin", icon: ShieldCheck })}
              </div>
            )}
          </nav>
        )}
      </div>

      {user && (
        <div className="space-y-3 border-t border-border pt-4">
          <div className="rounded-xl bg-muted/50 px-3.5 py-3">
            <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {isAdmin ? user.email : user.school || "Student"}
            </p>
          </div>
          {logoutError && (
            <p role="alert" className="px-2 text-xs font-medium text-red-600 dark:text-red-400">
              {logoutError}
            </p>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={signingOut}
            onClick={handleLogout}
            className="w-full justify-start gap-2.5 px-3.5 text-muted-foreground hover:text-foreground"
          >
            <LogOut className="h-4 w-4" />
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      )}
    </div>
  );
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, loading } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const adminView = searchParams.get("view") || "dashboard";

  React.useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/");
      return;
    }
    if (user.role !== "admin" && !user.onboarding_completed) {
      router.replace("/onboarding");
    }
  }, [loading, user, router]);

  if (loading || !user || (user.role !== "admin" && !user.onboarding_completed)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
          <p className="text-base font-medium text-foreground">Loading your workspace…</p>
          <p className="mt-1 text-sm text-muted-foreground">Checking your session</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside className="hidden border-r border-border bg-card lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto">
        <SidebarContent pathname={pathname} adminView={adminView} />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur-xs lg:hidden">
          <div className="flex items-center gap-2.5">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open navigation panel">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent>
                <SheetTitle className="sr-only">Navigation panel</SheetTitle>
                <SidebarContent
                  pathname={pathname}
                  adminView={adminView}
                  onNavigate={() => setMobileOpen(false)}
                />
              </SheetContent>
            </Sheet>
            <span className="text-[15px] font-bold tracking-tight">
              {user.role === "admin" && pathname.startsWith("/admin")
                ? "Student Overview"
                : "10th Social Science"}
            </span>
          </div>
          <ThemeToggle />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background p-6">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </div>
      }
    >
      <AppShellInner>{children}</AppShellInner>
    </React.Suspense>
  );
}

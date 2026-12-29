"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/components/auth-context";

export default function ProtectedAppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, loading } = useAuth();

  React.useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/");
      return;
    }
    if (!user.onboarding_completed) {
      router.replace("/onboarding");
    }
  }, [loading, user, router]);

  if (loading || !user || !user.onboarding_completed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FC] text-sm font-medium text-[#5B6785]">
        Loading your study workspace...
      </div>
    );
  }

  return <AppShell>{children}</AppShell>;
}

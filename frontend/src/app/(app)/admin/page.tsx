"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { DashboardPanel } from "@/components/admin/dashboard-panel";
import { LessonReviewPanel } from "@/components/admin/lesson-review-panel";
import { StudentsPanel } from "@/components/admin/students-panel";
import { useAuth } from "@/components/auth-context";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function AdminPageContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const view = searchParams.get("view") || "dashboard";

  if (user?.role !== "admin") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Admin access required</CardTitle>
          <CardDescription>
            Only the configured admin account can manage students and verify lessons.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (view === "students") {
    return <StudentsPanel />;
  }
  if (view === "lessons") {
    return <LessonReviewPanel />;
  }
  return <DashboardPanel />;
}

export default function AdminPage() {
  return (
    <React.Suspense
      fallback={<div className="h-40 animate-pulse rounded-2xl bg-muted/70" />}
    >
      <AdminPageContent />
    </React.Suspense>
  );
}

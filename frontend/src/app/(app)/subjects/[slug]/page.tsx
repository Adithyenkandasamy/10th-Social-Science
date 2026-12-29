"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Lock, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { ProgressRing } from "@/components/ui/progress-ring";
import { fetchSubjectDetail, type SubjectDetail } from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

export default function SubjectPage() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug || "history").toLowerCase();
  const theme = getSubjectTheme(slug);

  const [subject, setSubject] = React.useState<SubjectDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchSubjectDetail(slug)
      .then((data) => {
        if (active) setSubject(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load subject");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link href="/overview">
            <ArrowLeft className="h-4 w-4" />
            Back to Overview
          </Link>
        </Button>
      </div>

      <Card className={cn("border", theme.borderClass, theme.softBgClass)}>
        <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <Badge className={theme.badgeClass}>{theme.name}</Badge>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {subject?.name || theme.name}
            </h1>
            <p className="text-[15px] text-muted-foreground">
              {subject
                ? `${subject.lesson_count} textbook lessons · ${subject.published_count} ready to study`
                : "Loading lessons…"}
            </p>
          </div>
          <ProgressRing
            value={subject?.completion_pct ?? 0}
            size={64}
            strokeWidth={5}
            strokeClassName={theme.ringStroke}
          />
        </CardContent>
      </Card>

      {error && (
        <Card>
          <CardContent className="p-6">
            <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-24 animate-pulse rounded-2xl bg-muted/70" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {subject?.lessons.map((lesson) => {
            const cardInner = (
              <Card
                className={cn(
                  "transition-colors",
                  lesson.can_open ? "hover:border-primary/40 hover:bg-card/90" : "opacity-90",
                )}
              >
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold",
                          theme.badgeClass,
                        )}
                      >
                        {lesson.lesson_number}
                      </span>
                      <h2 className="text-base font-semibold text-foreground sm:text-lg">
                        {lesson.title}
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {lesson.can_open ? (
                        <>
                          <span
                            className="inline-flex items-center gap-0.5"
                            aria-label={`${lesson.stars ?? 0} of 3 stars`}
                          >
                            {[0, 1, 2].map((starIdx) => (
                              <Star
                                key={starIdx}
                                className={cn(
                                  "h-3.5 w-3.5",
                                  starIdx < (lesson.stars ?? 0)
                                    ? "fill-amber-400 text-amber-500"
                                    : "text-muted-foreground/35",
                                )}
                              />
                            ))}
                          </span>
                          <span className="text-sm font-semibold tabular-nums text-muted-foreground">
                            {lesson.total_pct}%
                          </span>
                          <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
                            Study
                            <ArrowRight className="h-4 w-4" />
                          </span>
                        </>
                      ) : (
                        <>
                          <Badge className="gap-1.5">
                            <Lock className="h-3 w-3" />
                            Coming soon
                          </Badge>
                          <span className="text-sm font-semibold tabular-nums text-muted-foreground">
                            {lesson.total_pct}%
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <ProgressBar
                    value={lesson.total_pct}
                    barClassName={theme.barClass}
                    label={`${lesson.title} completion`}
                  />
                </CardContent>
              </Card>
            );

            return lesson.can_open ? (
              <Link
                key={lesson.id}
                href={`/subjects/${slug}/lessons/${lesson.lesson_number}`}
                className="block"
              >
                {cardInner}
              </Link>
            ) : (
              <div key={lesson.id}>{cardInner}</div>
            );
          })}
        </div>
      )}
    </div>
  );
}

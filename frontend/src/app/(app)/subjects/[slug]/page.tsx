"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Lock, Star } from "lucide-react";
import { fetchSubjectDetail, type SubjectDetail } from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";

export default function SubjectDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug || "history").toLowerCase();
  const theme = getSubjectTheme(slug);

  const [subject, setSubject] = React.useState<SubjectDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    fetchSubjectDetail(slug)
      .then((res) => {
        if (active) setSubject(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load subject.");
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
      <Link
        href="/home"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5B6785] hover:text-[#1E2A4A]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Home
      </Link>

      <section
        className="flex items-center justify-between rounded-2xl border bg-white p-7"
        style={{ borderColor: theme.badgeStyle.borderColor }}
      >
        <div className="space-y-2">
          <span
            className="inline-block rounded-full px-3 py-1 text-xs font-bold"
            style={theme.badgeStyle}
          >
            {theme.name}
          </span>
          <h1 className="text-3xl font-bold text-[#1E2A4A]">{subject?.name || theme.name}</h1>
          <p className="text-sm text-[#5B6785]">{theme.description}</p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-bold tabular-nums text-[#1E2A4A]">
            {subject?.completion_pct ?? 0}%
          </p>
          <p className="text-xs font-semibold text-[#5B6785]">Overall progress</p>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-4 text-sm font-medium text-[#E5484D]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-20 animate-pulse rounded-2xl bg-[#EFF2F9]" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {(subject?.lessons ?? []).map((lesson) => {
            const isReadyHistory1 = slug === "history" && lesson.lesson_number === 1;
            const clickable = lesson.can_open;

            const inner = (
              <div
                className={`flex items-center justify-between rounded-2xl border bg-white p-5 transition-colors ${
                  clickable
                    ? "border-[#E2E7F3] hover:border-[#4F46E5]/50 hover:bg-[#FDFDFF]"
                    : "border-[#E2E7F3] opacity-70"
                }`}
              >
                <div className="flex items-center gap-4">
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold"
                    style={theme.badgeStyle}
                  >
                    {lesson.lesson_number}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-[#1E2A4A]">{lesson.title}</h2>
                      {isReadyHistory1 && (
                        <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-bold text-[#16A34A]">
                          Ready for review
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 h-1.5 w-72 overflow-hidden rounded-full bg-[#EFF2F9]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${lesson.total_pct}%`,
                          backgroundColor: theme.hex,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-5">
                  {clickable ? (
                    <>
                      <div className="flex items-center gap-1" aria-label={`${lesson.stars} of 3 stars`}>
                        {[0, 1, 2].map((s) => (
                          <Star
                            key={s}
                            className={
                              s < lesson.stars
                                ? "h-4 w-4 fill-[#F59E0B] text-[#F59E0B]"
                                : "h-4 w-4 text-[#CBD5E1]"
                            }
                          />
                        ))}
                      </div>
                      <span className="text-sm font-bold tabular-nums text-[#5B6785]">
                        {lesson.total_pct}%
                      </span>
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#4F46E5]">
                        Study <ArrowRight className="h-4 w-4" />
                      </span>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF2F9] px-3 py-1 text-xs font-semibold text-[#5B6785]">
                      <Lock className="h-3.5 w-3.5" />
                      Coming next
                    </span>
                  )}
                </div>
              </div>
            );

            return clickable ? (
              <Link
                key={lesson.id}
                href={`/subjects/${slug}/lessons/${lesson.lesson_number}`}
                className="block"
              >
                {inner}
              </Link>
            ) : (
              <div key={lesson.id}>{inner}</div>
            );
          })}
        </div>
      )}
    </div>
  );
}

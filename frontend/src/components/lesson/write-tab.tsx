"use client";

import * as React from "react";
import { CheckCircle2, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { LessonWritten } from "@/lib/api";

interface WriteTabProps {
  written: LessonWritten[];
  onWriteProgress: (pct: number) => Promise<void>;
}

export function WriteTab({ written, onWriteProgress }: WriteTabProps) {
  const [filterMarks, setFilterMarks] = React.useState<"all" | 2 | 5>("all");
  const [drafts, setDrafts] = React.useState<Record<number, string>>({});
  const [revealed, setRevealed] = React.useState<Record<number, boolean>>({});
  const [completed, setCompleted] = React.useState<Set<number>>(() => new Set());

  const indexed = written
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => filterMarks === "all" || item.marks === filterMarks);

  async function markPracticed(idx: number) {
    const next = new Set(completed);
    next.add(idx);
    setCompleted(next);
    const pct = Math.min(100, Math.round((next.size / Math.max(1, written.length)) * 100));
    await onWriteProgress(pct);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={filterMarks === "all" ? "default" : "outline"}
            onClick={() => setFilterMarks("all")}
          >
            All ({written.length})
          </Button>
          <Button
            size="sm"
            variant={filterMarks === 2 ? "default" : "outline"}
            onClick={() => setFilterMarks(2)}
          >
            2 Marks
          </Button>
          <Button
            size="sm"
            variant={filterMarks === 5 ? "default" : "outline"}
            onClick={() => setFilterMarks(5)}
          >
            5 Marks
          </Button>
        </div>
        <span className="text-sm text-muted-foreground tabular-nums">
          {completed.size} / {written.length} practiced
        </span>
      </div>

      <div className="space-y-4">
        {indexed.map(({ item, idx }) => {
          const text = drafts[idx] || "";
          const isShown = revealed[idx];
          const isDone = completed.has(idx);
          return (
            <Card key={idx}>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <CardTitle className="text-base font-semibold sm:text-lg">
                  {item.q}
                </CardTitle>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge>{item.marks} marks</Badge>
                  <Badge>p.{item.page}</Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor={`write-q-${idx}`} className="block text-sm font-medium text-muted-foreground">
                    Write your answer in your own words first, then check the model answer:
                  </label>
                  <textarea
                    id={`write-q-${idx}`}
                    rows={item.marks === 5 ? 5 : 3}
                    value={text}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [idx]: e.target.value }))}
                    placeholder="Type your answer here..."
                    className="w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={text.trim().length < 3}
                    onClick={() => setRevealed((prev) => ({ ...prev, [idx]: true }))}
                  >
                    <Eye className="h-4 w-4" />
                    {text.trim().length < 3 ? "Type at least a few words first" : "Show model answer"}
                  </Button>

                  {isShown && (
                    <Button
                      size="sm"
                      variant={isDone ? "secondary" : "default"}
                      onClick={() => void markPracticed(idx)}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {isDone ? "Practiced" : "Mark as practiced"}
                    </Button>
                  )}
                </div>

                {isShown && (
                  <div className="rounded-xl border border-border bg-muted/45 p-4 text-[15px] leading-relaxed text-foreground">
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Model Answer
                    </p>
                    <p className="whitespace-pre-line">{item.answer}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

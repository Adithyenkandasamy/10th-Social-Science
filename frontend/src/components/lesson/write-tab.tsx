"use client";

import * as React from "react";
import { CheckCircle2, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  LessonWritten,
  WrittenItemUpdatePayload,
  WrittenStateMap,
} from "@/lib/api";

interface WriteTabProps {
  written: LessonWritten[];
  initialWrittenState?: WrittenStateMap;
  onWriteSave: (item: WrittenItemUpdatePayload) => Promise<void>;
}

function buildInitialDrafts(state?: WrittenStateMap): Record<number, string> {
  const out: Record<number, string> = {};
  if (!state) return out;
  for (const [key, value] of Object.entries(state)) {
    const idx = Number(key);
    if (Number.isInteger(idx) && idx >= 0 && typeof value?.draft === "string") {
      out[idx] = value.draft;
    }
  }
  return out;
}

function buildInitialRevealed(state?: WrittenStateMap): Record<number, boolean> {
  const out: Record<number, boolean> = {};
  if (!state) return out;
  for (const [key, value] of Object.entries(state)) {
    const idx = Number(key);
    if (Number.isInteger(idx) && idx >= 0 && value?.revealed) {
      out[idx] = true;
    }
  }
  return out;
}

function buildInitialCompleted(state?: WrittenStateMap): Set<number> {
  const out = new Set<number>();
  if (!state) return out;
  for (const [key, value] of Object.entries(state)) {
    const idx = Number(key);
    if (Number.isInteger(idx) && idx >= 0 && value?.completed) {
      out.add(idx);
    }
  }
  return out;
}

export function WriteTab({ written, initialWrittenState, onWriteSave }: WriteTabProps) {
  const [filterMarks, setFilterMarks] = React.useState<"all" | 2 | 5>("all");
  const [drafts, setDrafts] = React.useState<Record<number, string>>(() =>
    buildInitialDrafts(initialWrittenState),
  );
  const [revealed, setRevealed] = React.useState<Record<number, boolean>>(() =>
    buildInitialRevealed(initialWrittenState),
  );
  const [completed, setCompleted] = React.useState<Set<number>>(() =>
    buildInitialCompleted(initialWrittenState),
  );
  const [savingIdx, setSavingIdx] = React.useState<number | null>(null);

  const timersRef = React.useRef<Record<number, number>>({});
  const lastSavedDraftRef = React.useRef<Record<number, string>>(
    buildInitialDrafts(initialWrittenState),
  );
  const draftsRef = React.useRef(drafts);
  draftsRef.current = drafts;

  const flushDraft = React.useCallback(
    async (idx: number, draftText: string) => {
      if (timersRef.current[idx]) {
        window.clearTimeout(timersRef.current[idx]);
        delete timersRef.current[idx];
      }
      if (lastSavedDraftRef.current[idx] === draftText) return;
      lastSavedDraftRef.current[idx] = draftText;
      setSavingIdx(idx);
      try {
        await onWriteSave({ index: idx, draft: draftText });
      } finally {
        setSavingIdx((curr) => (curr === idx ? null : curr));
      }
    },
    [onWriteSave],
  );

  React.useEffect(() => {
    const timers = timersRef.current;
    const savedMap = lastSavedDraftRef.current;
    return () => {
      for (const [k, timerId] of Object.entries(timers)) {
        window.clearTimeout(timerId);
        const idx = Number(k);
        const latest = draftsRef.current[idx] ?? "";
        if (savedMap[idx] !== latest) {
          savedMap[idx] = latest;
          void onWriteSave({ index: idx, draft: latest });
        }
      }
    };
  }, [onWriteSave]);

  function handleDraftChange(idx: number, value: string) {
    setDrafts((prev) => ({ ...prev, [idx]: value }));
    if (timersRef.current[idx]) {
      window.clearTimeout(timersRef.current[idx]);
    }
    timersRef.current[idx] = window.setTimeout(() => {
      void flushDraft(idx, value);
    }, 500);
  }

  async function handleReveal(idx: number) {
    const draftText = drafts[idx] || "";
    if (timersRef.current[idx]) {
      window.clearTimeout(timersRef.current[idx]);
      delete timersRef.current[idx];
    }
    lastSavedDraftRef.current[idx] = draftText;
    setRevealed((prev) => ({ ...prev, [idx]: true }));
    await onWriteSave({ index: idx, draft: draftText, revealed: true });
  }

  async function markPracticed(idx: number) {
    const draftText = drafts[idx] || "";
    if (timersRef.current[idx]) {
      window.clearTimeout(timersRef.current[idx]);
      delete timersRef.current[idx];
    }
    lastSavedDraftRef.current[idx] = draftText;
    const next = new Set(completed);
    next.add(idx);
    setCompleted(next);
    setRevealed((prev) => ({ ...prev, [idx]: true }));
    await onWriteSave({ index: idx, draft: draftText, revealed: true, completed: true });
  }

  const indexed = written
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => filterMarks === "all" || item.marks === filterMarks);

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
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor={`write-q-${idx}`} className="block text-sm font-medium text-muted-foreground">
                      Write your answer in your own words first, then check the model answer:
                    </label>
                    {savingIdx === idx && (
                      <span className="text-xs text-muted-foreground">Saving draft…</span>
                    )}
                  </div>
                  <textarea
                    id={`write-q-${idx}`}
                    rows={item.marks === 5 ? 5 : 3}
                    value={text}
                    onChange={(e) => handleDraftChange(idx, e.target.value)}
                    onBlur={(e) => void flushDraft(idx, e.target.value)}
                    placeholder="Type your answer here..."
                    className="w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={text.trim().length < 3}
                    onClick={() => void handleReveal(idx)}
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

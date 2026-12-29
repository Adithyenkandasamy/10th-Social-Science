"use client";

import * as React from "react";
import {
  Bookmark,
  CheckCircle2,
  Eye,
  Lightbulb,
  ListOrdered,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SpeakButton } from "@/components/ui/speak-button";
import type {
  LessonWritten,
  LessonWrittenPoint,
  WrittenItemState,
  WrittenStateMap,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface WriteTabProps {
  written: LessonWritten[];
  initialWrittenState?: WrittenStateMap;
  focusQuestionId?: string | null;
  onWriteProgress: (payload: {
    question_id: string;
    revealed_point_id?: string;
    arranged?: boolean;
    trick_shown?: boolean;
    status?: "got_it" | "need_again";
  }) => Promise<void>;
}

function getWrittenId(item: LessonWritten, idx: number): string {
  return item.id || `written-${idx}`;
}

function deterministicShuffle(points: LessonWrittenPoint[], seedStr: string): LessonWrittenPoint[] {
  if (points.length <= 1) return points;
  const copy = [...points];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  // Ensure order differs from original if 2+ elements
  if (copy.every((pt, idx) => pt.id === points[idx].id)) {
    [copy[0], copy[copy.length - 1]] = [copy[copy.length - 1], copy[0]];
  }
  return copy;
}

export function WriteTab({
  written,
  initialWrittenState = {},
  focusQuestionId,
  onWriteProgress,
}: WriteTabProps) {
  const [filterMarks, setFilterMarks] = React.useState<"all" | 2 | 5>("all");
  const [stateMap, setStateMap] = React.useState<WrittenStateMap>(() => initialWrittenState);
  const [arrangePicks, setArrangePicks] = React.useState<Record<string, string[]>>({});
  const [arrangeError, setArrangeError] = React.useState<Record<string, string>>({});
  const [legacyRevealed, setLegacyRevealed] = React.useState<Record<string, boolean>>({});
  const [arranging, setArranging] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    setStateMap(initialWrittenState);
  }, [initialWrittenState]);

  React.useEffect(() => {
    if (!focusQuestionId) return;
    const targetIdx = written.findIndex((w, i) => getWrittenId(w, i) === focusQuestionId);
    if (targetIdx >= 0) {
      setFilterMarks(written[targetIdx].marks === 5 ? 5 : 2);
    }
  }, [focusQuestionId, written]);

  function getItemState(qid: string): WrittenItemState {
    return (
      stateMap[qid] || {
        revealed_points: [],
        arranged: false,
        trick_shown: false,
        status: null,
        completed: false,
        draft: "",
        revealed: false,
      }
    );
  }

  async function handleRevealPoint(qid: string, pointId: string) {
    const curr = getItemState(qid);
    const revealed = curr.revealed_points || [];
    if (!revealed.includes(pointId)) {
      setStateMap((prev) => ({
        ...prev,
        [qid]: { ...curr, revealed_points: [...revealed, pointId] },
      }));
    }
    await onWriteProgress({ question_id: qid, revealed_point_id: pointId });
  }

  async function handleStatus(qid: string, status: "got_it" | "need_again") {
    const curr = getItemState(qid);
    setStateMap((prev) => ({
      ...prev,
      [qid]: {
        ...curr,
        status,
        completed: status === "got_it" ? true : curr.completed,
      },
    }));
    await onWriteProgress({ question_id: qid, status });
  }

  async function handleMarkArranged(qid: string) {
    const curr = getItemState(qid);
    setStateMap((prev) => ({
      ...prev,
      [qid]: { ...curr, arranged: true },
    }));
    await onWriteProgress({ question_id: qid, arranged: true });
  }

  async function handleShowFullAnswer(qid: string) {
    const curr = getItemState(qid);
    setStateMap((prev) => ({
      ...prev,
      [qid]: { ...curr, trick_shown: true },
    }));
    await onWriteProgress({ question_id: qid, trick_shown: true });
  }

  const gotItCount = written.filter((w, idx) => {
    const st = getItemState(getWrittenId(w, idx));
    return st.status === "got_it" || st.completed;
  }).length;

  const indexed = written
    .map((item, idx) => ({ item, idx, qid: getWrittenId(item, idx) }))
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
          {gotItCount} / {written.length} got it
        </span>
      </div>

      <div className="space-y-5">
        {indexed.map(({ item, qid }) => {
          const st = getItemState(qid);
          const points = item.points || [];
          const revealedIds = st.revealed_points || [];
          const isGotIt = st.status === "got_it" || st.completed;
          const isNeedAgain = st.status === "need_again";
          const isFocused = focusQuestionId === qid;

          // 2-mark & 5-mark interactive point-reveal flow
          if (points.length > 0) {
            const revealedCount = points.filter((pt) => revealedIds.includes(pt.id)).length;
            const allPointsRevealed = revealedCount >= points.length;
            const nextPoint = points[revealedCount];
            const isFiveMark = item.marks >= 5;
            const arranged = Boolean(st.arranged);
            const fullAnswerShown = Boolean(st.trick_shown);
            const shuffledPoints = deterministicShuffle(points, qid);
            const currentPicks = arrangePicks[qid] || [];

            return (
              <Card
                key={qid}
                id={`write-${qid}`}
                className={cn(isFocused ? "ring-2 ring-primary/50" : "")}
              >
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge>{item.marks} marks</Badge>
                      {isGotIt && (
                        <Badge className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                          Got it
                        </Badge>
                      )}
                      {isNeedAgain && (
                        <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300">
                          Need again
                        </Badge>
                      )}
                    </div>
                    <SpeakButton speechId={`${qid}-q`} text={item.q} label="Question" />
                  </div>
                  <CardTitle className="text-base font-semibold sm:text-lg">
                    {item.q}
                  </CardTitle>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Revealed points list */}
                  {revealedCount > 0 && !(isFiveMark && arranging[qid] && !arranged) && (
                    <ol className="space-y-2.5">
                      {points.slice(0, revealedCount).map((pt, pIdx) => (
                        <li
                          key={pt.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-border bg-background/70 p-3.5 text-[15px] leading-relaxed"
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                              {pIdx + 1}
                            </span>
                            <span>{pt.text}</span>
                          </div>
                          <SpeakButton
                            speechId={`${pt.id}-listen`}
                            text={`Point ${pIdx + 1}. ${pt.text}`}
                            label={`point ${pIdx + 1}`}
                            compact
                          />
                        </li>
                      ))}
                    </ol>
                  )}

                  {/* Step 1: Reveal points one by one */}
                  {!allPointsRevealed && nextPoint && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleRevealPoint(qid, nextPoint.id)}
                    >
                      <Eye className="h-4 w-4" />
                      Reveal Point {revealedCount + 1} of {points.length}
                    </Button>
                  )}

                  {/* 2-MARK FINISH: Got it / Need again */}
                  {!isFiveMark && allPointsRevealed && (
                    <div className="flex flex-wrap gap-2.5 border-t border-border pt-3">
                      <Button
                        type="button"
                        size="sm"
                        variant={isGotIt ? "default" : "outline"}
                        onClick={() => void handleStatus(qid, "got_it")}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Got it
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={isNeedAgain ? "default" : "outline"}
                        onClick={() => void handleStatus(qid, "need_again")}
                      >
                        <Bookmark className="h-4 w-4" />
                        Need again
                      </Button>
                    </div>
                  )}

                  {/* 5-MARK STEP 2: Arrange points by tapping */}
                  {isFiveMark && allPointsRevealed && !arranged && !arranging[qid] && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setArranging((prev) => ({ ...prev, [qid]: true }))}
                    >
                      <ListOrdered className="h-4 w-4" />
                      Hide points and arrange them
                    </Button>
                  )}

                  {isFiveMark && allPointsRevealed && !arranged && arranging[qid] && (
                    <div className="space-y-4 rounded-2xl border border-border bg-muted/35 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <ListOrdered className="h-4 w-4 text-primary" />
                          <span>Arrange these {points.length} points in order by tapping</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setArrangePicks((prev) => ({ ...prev, [qid]: [] }));
                            setArrangeError((prev) => ({ ...prev, [qid]: "" }));
                          }}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reset
                        </Button>
                      </div>

                      {/* Selected order slots */}
                      {currentPicks.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Your order ({currentPicks.length}/{points.length})
                          </p>
                          <div className="space-y-1.5">
                            {currentPicks.map((pid, orderIdx) => {
                              const found = points.find((x) => x.id === pid);
                              if (!found) return null;
                              return (
                                <button
                                  key={pid}
                                  type="button"
                                  onClick={() => {
                                    setArrangePicks((prev) => ({
                                      ...prev,
                                      [qid]: (prev[qid] || []).filter((id) => id !== pid),
                                    }));
                                    setArrangeError((prev) => ({ ...prev, [qid]: "" }));
                                  }}
                                  className="flex w-full items-start gap-2.5 rounded-xl border border-primary/40 bg-primary/5 p-3 text-left text-sm font-medium cursor-pointer"
                                >
                                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                                    {orderIdx + 1}
                                  </span>
                                  <span className="flex-1">{found.text}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Unpicked point buttons */}
                      <div className="space-y-2">
                        {shuffledPoints
                          .filter((pt) => !currentPicks.includes(pt.id))
                          .map((pt) => (
                            <div key={pt.id} className="flex items-stretch gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setArrangePicks((prev) => ({
                                    ...prev,
                                    [qid]: [...(prev[qid] || []), pt.id],
                                  }));
                                  setArrangeError((prev) => ({ ...prev, [qid]: "" }));
                                }}
                                className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted/60 cursor-pointer"
                              >
                                {pt.text}
                              </button>
                              <SpeakButton
                                speechId={`${pt.id}-chip`}
                                text={pt.text}
                                label="point"
                                compact
                                className="self-center shrink-0"
                              />
                            </div>
                          ))}
                      </div>

                      {arrangeError[qid] && (
                        <p className="text-sm font-medium text-red-600 dark:text-red-400">
                          {arrangeError[qid]}
                        </p>
                      )}

                      {currentPicks.length === points.length && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            const isExactOrder = points.every((pt, idx) => currentPicks[idx] === pt.id);
                            if (isExactOrder) {
                              setArrangeError((prev) => ({ ...prev, [qid]: "" }));
                              void handleMarkArranged(qid);
                            } else {
                              setArrangeError((prev) => ({
                                ...prev,
                                [qid]: "Not quite in order. Tap points in steps 1 to 5 and check again.",
                              }));
                            }
                          }}
                        >
                          <Sparkles className="h-4 w-4" />
                          Check order
                        </Button>
                      )}
                    </div>
                  )}

                  {/* 5-MARK STEP 3 & 4: Memory trick, then full answer, then Got it / Need again */}
                  {isFiveMark && arranged && (
                    <div className="space-y-4 border-t border-border pt-4">
                      {item.memory_trick && (
                        <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-50/75 p-4 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-200">
                          <div className="flex items-start gap-2.5">
                            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                            <div>
                              <p className="font-semibold">Memory trick</p>
                              <p className="mt-0.5 leading-relaxed">{item.memory_trick}</p>
                            </div>
                          </div>
                          <SpeakButton
                            speechId={`${qid}-trick`}
                            text={`Memory trick. ${item.memory_trick}`}
                            label="trick"
                            compact
                          />
                        </div>
                      )}

                      {!fullAnswerShown ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleShowFullAnswer(qid)}
                        >
                          <Eye className="h-4 w-4" />
                          Show full answer
                        </Button>
                      ) : (
                        <>
                          <div className="rounded-xl border border-border bg-muted/45 p-4 text-[15px] leading-relaxed text-foreground">
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                Full Model Answer
                              </p>
                              <SpeakButton
                                speechId={`${qid}-full-ans`}
                                text={item.answer}
                                label="Full answer"
                                compact
                              />
                            </div>
                            <p className="whitespace-pre-line">{item.answer}</p>
                          </div>

                          <div className="flex flex-wrap gap-2.5">
                            <Button
                              type="button"
                              size="sm"
                              variant={isGotIt ? "default" : "outline"}
                              onClick={() => void handleStatus(qid, "got_it")}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              Got it
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={isNeedAgain ? "default" : "outline"}
                              onClick={() => void handleStatus(qid, "need_again")}
                            >
                              <Bookmark className="h-4 w-4" />
                              Need again
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          }

          // Fallback for Lessons 02-10 (no typing boxes; direct reveal + Got it / Need again)
          const isShown = Boolean(legacyRevealed[qid] || isGotIt);
          return (
            <Card key={qid}>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <CardTitle className="text-base font-semibold sm:text-lg">
                  {item.q}
                </CardTitle>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge>{item.marks} marks</Badge>
                  <SpeakButton speechId={`${qid}-q`} text={item.q} compact />
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {!isShown ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setLegacyRevealed((prev) => ({ ...prev, [qid]: true }))}
                  >
                    <Eye className="h-4 w-4" />
                    Show model answer
                  </Button>
                ) : (
                  <>
                    <div className="rounded-xl border border-border bg-muted/45 p-4 text-[15px] leading-relaxed text-foreground">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Model Answer
                        </p>
                        <SpeakButton speechId={`${qid}-ans`} text={item.answer} compact />
                      </div>
                      <p className="whitespace-pre-line">{item.answer}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={isGotIt ? "default" : "outline"}
                        onClick={() => void handleStatus(qid, "got_it")}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Got it
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={isNeedAgain ? "default" : "outline"}
                        onClick={() => void handleStatus(qid, "need_again")}
                      >
                        <Bookmark className="h-4 w-4" />
                        Need again
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

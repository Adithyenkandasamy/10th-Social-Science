"use client";

import * as React from "react";
import { ArrowDownUp, ArrowLeft, ArrowRight, CalendarClock, RotateCcw } from "lucide-react";
import { CorrectPopCard, DrawTick, WrongShake } from "@/components/animations/feedback";
import { SpeakButton } from "@/components/ui/speak-button";
import { shuffleOptions } from "@/lib/utils";
import type { LessonTimelineItem, RememberState } from "@/lib/api";

interface TimelinePanelProps {
  timeline: LessonTimelineItem[];
  rememberState: RememberState;
  onExplore: (id: string) => Promise<void>;
  onMatchDone: (isCorrect: boolean, el?: HTMLElement | null) => Promise<{ points_delta: number }>;
  onOrderDone: (isCorrect: boolean, el?: HTMLElement | null) => Promise<{ points_delta: number }>;
  onNextStage?: () => void;
}

export function TimelinePanel({
  timeline,
  rememberState,
  onExplore,
  onMatchDone,
  onOrderDone,
  onNextStage,
}: TimelinePanelProps) {
  const [subMode, setSubMode] = React.useState<"learn" | "match" | "reorder">("learn");
  const exploredSet = React.useMemo(
    () => new Set(rememberState.timeline_explored),
    [rememberState.timeline_explored],
  );

  // Pick 5 events with unique years
  const gameSet = React.useMemo(() => {
    const out: { id: string; year: string; event: string; order: number }[] = [];
    const seenY = new Set<string>();
    const step = Math.max(1, Math.floor(timeline.length / 5));
    for (let i = 0; i < timeline.length && out.length < 5; i += step) {
      const t = timeline[i];
      if (!seenY.has(t.year)) {
        seenY.add(t.year);
        out.push({ id: t.id || `tl-${i}`, year: t.year, event: t.event, order: t.order ?? i + 1 });
      }
    }
    return out;
  }, [timeline]);

  // Match years <-> events
  const [selYearId, setSelYearId] = React.useState<string | null>(null);
  const [matchedIds, setMatchedIds] = React.useState<Set<string>>(new Set());
  const [matchResult, setMatchResult] = React.useState<{ ok: boolean; msg: string } | null>(null);
  const [matchShake, setMatchShake] = React.useState(0);
  const shuffledEvents = React.useMemo(() => shuffleOptions(gameSet, 1), [gameSet]);

  // Reorder state
  const [picks, setPicks] = React.useState<string[]>([]);
  const [orderResult, setOrderResult] = React.useState<{ ok: boolean; delta: number } | null>(null);
  const [orderShake, setOrderShake] = React.useState(0);

  return (
    <div className="space-y-5">
      {/* 1. Explore Timeline (opens directly, one bottom CTA) */}
      {subMode === "learn" && (
        <div className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-6">
          <ol className="relative space-y-3 pl-6 before:absolute before:bottom-3 before:left-[9px] before:top-3 before:w-0.5 before:bg-[#E2E7F3]">
            {timeline.map((item, idx) => {
              const id = item.id || `tl-${idx}`;
              const studied = exploredSet.has(id);
              return (
                <li key={id} className="relative">
                  <span
                    className={`absolute -left-6 top-3 h-4 w-4 rounded-full border-4 border-white ${
                      studied ? "bg-[#16A34A]" : "bg-[#B45309]"
                    }`}
                  />
                  <div
                    onClick={() => void onExplore(id)}
                    className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-3.5 transition-colors ${
                      studied
                        ? "border-[#BBF7D0] bg-[#F0FDF4]"
                        : "border-[#E2E7F3] bg-[#F7F8FC] hover:border-[#4F46E5]/40"
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <span className="w-16 shrink-0 text-sm font-bold tabular-nums text-[#B45309]">
                        {item.year}
                      </span>
                      <span className="text-sm text-[#1E2A4A]">{item.event}</span>
                    </div>
                    <SpeakButton
                      speechId={`tl-${id}`}
                      text={`${item.year}. ${item.event}`}
                      label={`${item.year} event`}
                      compact
                    />
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="flex items-center justify-between border-t border-[#E2E7F3] pt-4">
            <span className="text-xs font-medium text-[#5B6785]">
              {exploredSet.size} of {timeline.length} events explored
            </span>
            <button
              type="button"
              onClick={() => setSubMode("match")}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA]"
            >
              <span>Check yourself</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 2. Match Year <-> Event */}
      {subMode === "match" && (
        <WrongShake shakeKey={matchShake}>
          <div className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#1E2A4A]">
                <CalendarClock className="h-4 w-4 text-[#B45309]" />
                <span>Tap a Year, then tap the Event that happened in that year</span>
              </div>
              <button
                type="button"
                onClick={() => setSubMode("learn")}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#5B6785] hover:text-[#4F46E5]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>View timeline</span>
              </button>
            </div>

            <div className="grid grid-cols-12 gap-5">
              <div className="col-span-3 space-y-2">
                {gameSet.map((g) => {
                  const done = matchedIds.has(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      disabled={done}
                      onClick={() => setSelYearId(g.id)}
                      className={`w-full cursor-pointer rounded-xl border p-3.5 text-center text-sm font-bold tabular-nums ${
                        done
                          ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                          : selYearId === g.id
                            ? "border-[#4F46E5] bg-[#EEF0FA] text-[#4F46E5]"
                            : "border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A]"
                      }`}
                    >
                      {g.year}
                    </button>
                  );
                })}
              </div>

              <div className="col-span-9 space-y-2">
                {shuffledEvents.map((ev) => {
                  const done = matchedIds.has(ev.id);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      disabled={done || !selYearId}
                      onClick={async (e) => {
                        if (!selYearId) return;
                        if (selYearId === ev.id) {
                          const next = new Set(matchedIds);
                          next.add(ev.id);
                          setMatchedIds(next);
                          setSelYearId(null);
                          if (next.size === gameSet.length) {
                            const res = await onMatchDone(true, e.currentTarget);
                            setMatchResult({
                              ok: true,
                              msg: `All dates matched! ${res.points_delta > 0 ? `+${res.points_delta} pts` : ""}`,
                            });
                          } else {
                            setMatchResult({ ok: true, msg: `${ev.year}: ${ev.event}` });
                          }
                        } else {
                          setMatchShake((k) => k + 1);
                          await onMatchDone(false);
                          setMatchResult({ ok: false, msg: "Not a match — pick the right year." });
                        }
                      }}
                      className={`w-full cursor-pointer rounded-xl border p-3.5 text-left text-sm ${
                        done
                          ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                          : selYearId
                            ? "border-[#E2E7F3] bg-white text-[#1E2A4A] hover:border-[#4F46E5]"
                            : "border-[#E2E7F3] bg-[#F7F8FC] text-[#5B6785]"
                      }`}
                    >
                      {ev.event}
                    </button>
                  );
                })}
              </div>
            </div>

            {matchResult && (
              <div
                className={`flex items-center justify-between rounded-xl border p-3.5 text-sm font-semibold ${
                  matchResult.ok
                    ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]"
                    : "border-[#FECACA] bg-[#FEF2F2] text-[#E5484D]"
                }`}
              >
                <span>{matchResult.msg}</span>
                {matchedIds.size === gameSet.length && (
                  <button
                    type="button"
                    onClick={() => setSubMode("reorder")}
                    className="cursor-pointer rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    Next: Reorder →
                  </button>
                )}
              </div>
            )}
          </div>
        </WrongShake>
      )}

      {/* 3. Reorder */}
      {subMode === "reorder" && (
        <WrongShake shakeKey={orderShake}>
          <CorrectPopCard
            popping={Boolean(orderResult?.ok)}
            className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#1E2A4A]">
                <ArrowDownUp className="h-4 w-4 text-[#4F46E5]" />
                <span>Tap events from earliest to latest ({picks.length}/{gameSet.length})</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSubMode("learn")}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#5B6785] hover:text-[#4F46E5]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>View timeline</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPicks([]);
                    setOrderResult(null);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2E7F3] px-3 py-1.5 text-xs font-semibold text-[#5B6785]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {shuffledEvents.map((ev) => {
                const slotIdx = picks.indexOf(ev.id);
                const picked = slotIdx !== -1;
                const rightSlot = orderResult && picked && gameSet[slotIdx]?.id === ev.id;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    disabled={Boolean(orderResult)}
                    onClick={() =>
                      setPicks((prev) =>
                        prev.includes(ev.id) ? prev.filter((x) => x !== ev.id) : [...prev, ev.id],
                      )
                    }
                    className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3.5 text-left text-sm ${
                      orderResult
                        ? rightSlot
                          ? "border-[#16A34A] bg-[#F0FDF4]"
                          : "border-[#E5484D] bg-[#FEF2F2]"
                        : picked
                          ? "border-[#4F46E5] bg-[#EEF0FA]"
                          : "border-[#E2E7F3] bg-white hover:border-[#4F46E5]"
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        picked ? "bg-[#4F46E5] text-white" : "bg-[#EFF2F9] text-[#5B6785]"
                      }`}
                    >
                      {picked ? slotIdx + 1 : "?"}
                    </span>
                    <div className="flex-1">
                      {orderResult && (
                        <span className="mr-2 font-bold text-[#B45309]">{ev.year}:</span>
                      )}
                      <span className="text-[#1E2A4A]">{ev.event}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {picks.length === gameSet.length && !orderResult && (
              <button
                type="button"
                onClick={async (e) => {
                  const ok = gameSet.every((g, idx) => picks[idx] === g.id);
                  const res = await onOrderDone(ok, e.currentTarget);
                  setOrderResult({ ok, delta: res.points_delta });
                  if (!ok) setOrderShake((k) => k + 1);
                }}
                className="cursor-pointer rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white"
              >
                Check Order
              </button>
            )}

            {orderResult && (
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  orderResult.ok
                    ? "border-[#BBF7D0] bg-[#F0FDF4]"
                    : "border-[#FECACA] bg-[#FEF2F2]"
                }`}
              >
                <div className="flex items-center justify-between gap-3 font-bold">
                  <div className="flex items-center gap-2">
                    {orderResult.ok ? (
                      <>
                        <DrawTick />
                        <span className="text-[#16A34A]">
                          Right timeline order!{" "}
                          {orderResult.delta > 0 ? `+${orderResult.delta} pts` : ""}
                        </span>
                      </>
                    ) : (
                      <span className="text-[#E5484D]">
                        Years shown above — tap Reset to try again (+5 pts).
                      </span>
                    )}
                  </div>
                  {orderResult.ok && (
                    <button
                      type="button"
                      onClick={() => (onNextStage ? onNextStage() : setSubMode("learn"))}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-1.5 text-xs font-semibold text-white"
                    >
                      <span>{onNextStage ? "Continue to Map" : "View Timeline"}</span>
                      {onNextStage && <ArrowRight className="h-3.5 w-3.5" />}
                    </button>
                  )}
                </div>
              </div>
            )}
          </CorrectPopCard>
        </WrongShake>
      )}
    </div>
  );
}

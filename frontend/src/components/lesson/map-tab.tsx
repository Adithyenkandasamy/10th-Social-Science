"use client";

import * as React from "react";
import { CheckCircle2, Compass, MapPin, RotateCcw, XCircle } from "lucide-react";
import { resolveRegionMap } from "@/components/lesson/maps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SpeakButton } from "@/components/ui/speak-button";
import type { LessonMapData, LessonMapLocation, MapState } from "@/lib/api";
import type { SubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

interface MapTabProps {
  mapData: LessonMapData;
  initialMapState?: MapState;
  theme: SubjectTheme;
  onMapCheck: (targetId: string, tappedId: string) => Promise<void>;
}

export function MapTab({
  mapData,
  initialMapState,
  theme,
  onMapCheck,
}: MapTabProps) {
  const locations = mapData.locations;
  const regionMap = resolveRegionMap(mapData.region);
  const MapArtwork = regionMap.Artwork;

  const [correctIds, setCorrectIds] = React.useState<Set<string>>(
    () => new Set(initialMapState?.correct_ids ?? []),
  );
  const [currentIdx, setCurrentIdx] = React.useState<number>(() => {
    const done = new Set(initialMapState?.correct_ids ?? []);
    const firstTodo = locations.findIndex((loc) => !done.has(loc.id));
    return firstTodo >= 0 ? firstTodo : 0;
  });
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [checked, setChecked] = React.useState(false);

  React.useEffect(() => {
    setCorrectIds(new Set(initialMapState?.correct_ids ?? []));
  }, [initialMapState?.correct_ids]);

  const target: LessonMapLocation | undefined = locations[currentIdx];
  const tappedLocation = locations.find((loc) => loc.id === selectedId) ?? null;
  const isRight =
    checked && selectedId !== null && target !== undefined && selectedId === target.id;
  const masteredCount = correctIds.size;

  async function handleCheck() {
    if (!target || !selectedId || checked) return;
    setChecked(true);
    if (selectedId === target.id) {
      setCorrectIds((prev) => {
        const next = new Set(prev);
        next.add(target.id);
        return next;
      });
    }
    await onMapCheck(target.id, selectedId);
  }

  function handleTryAgain() {
    setSelectedId(null);
    setChecked(false);
  }

  function handleSelectTargetIndex(idx: number) {
    setCurrentIdx(idx);
    setSelectedId(null);
    setChecked(false);
  }

  function handleNext() {
    if (locations.length === 0) return;
    const afterTodo = locations.findIndex(
      (loc, idx) => idx > currentIdx && !correctIds.has(loc.id),
    );
    const anyTodo = locations.findIndex((loc, idx) => idx !== currentIdx && !correctIds.has(loc.id));
    const nextIdx =
      afterTodo >= 0
        ? afterTodo
        : anyTodo >= 0
          ? anyTodo
          : (currentIdx + 1) % locations.length;
    handleSelectTargetIndex(nextIdx);
  }

  if (!target) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          No map locations available for this lesson.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="space-y-2 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge className={theme.badgeClass}>
                <Compass className="mr-1 h-3.5 w-3.5" />
                {mapData.title}
              </Badge>
              <span className="text-xs text-muted-foreground">p. {target.page}</span>
            </div>
            <Badge
              className={
                masteredCount === locations.length
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : undefined
              }
            >
              {masteredCount} / {locations.length} found
            </Badge>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Location {currentIdx + 1} of {locations.length} — Tap on map
              </p>
              <CardTitle className="mt-0.5 text-xl sm:text-2xl">{target.name}</CardTitle>
            </div>
            <SpeakButton
              speechId={`map-prompt-${target.id}`}
              text={`Find on the map: ${target.name}`}
              label={target.name}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-border bg-sky-50 dark:bg-slate-900">
            <svg
              viewBox={`0 0 ${regionMap.width} ${regionMap.height}`}
              role="img"
              aria-label={`${mapData.title} interactive map`}
              className="block h-auto w-full touch-manipulation select-none"
            >
              <MapArtwork />

              {/* Location markers */}
              {locations.map((loc, idx) => {
                const cx = (loc.x / 100) * regionMap.width;
                const cy = (loc.y / 100) * regionMap.height;
                const isSelected = selectedId === loc.id;
                const isTarget = target.id === loc.id;
                const isAlreadyMastered = correctIds.has(loc.id);

                let fillClass =
                  "fill-card stroke-foreground/75 hover:fill-primary/25 dark:fill-slate-800 dark:stroke-slate-100";
                let showLabel = false;

                if (!checked) {
                  if (isSelected) {
                    fillClass = "fill-primary stroke-primary-foreground";
                  } else if (isAlreadyMastered) {
                    fillClass = "fill-emerald-500/85 stroke-white";
                  }
                } else {
                  if (isTarget) {
                    fillClass = "fill-emerald-500 stroke-white";
                    showLabel = true;
                  } else if (isSelected) {
                    fillClass = "fill-rose-500 stroke-white";
                    showLabel = true;
                  }
                }

                // Keep tooltip badge inside viewBox bounds
                const badgeHalfW = Math.max(36, loc.name.length * 3.8 + 10);
                const labelX = Math.min(
                  regionMap.width - badgeHalfW - 6,
                  Math.max(badgeHalfW + 6, cx),
                );
                const labelY = cy < 44 ? cy + 28 : cy - 16;

                return (
                  <g
                    key={loc.id}
                    role="button"
                    tabIndex={checked ? -1 : 0}
                    aria-label={`Map pin ${idx + 1}`}
                    onClick={() => {
                      if (!checked) setSelectedId(loc.id);
                    }}
                    onKeyDown={(e) => {
                      if (!checked && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        setSelectedId(loc.id);
                      }
                    }}
                    className={checked ? "cursor-default" : "cursor-pointer"}
                  >
                    {/* Non-overlapping transparent hit area sized cleanly for Balkan cluster */}
                    <circle cx={cx} cy={cy} r={16} fill="transparent" />

                    {(isSelected || (checked && isTarget)) && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={13}
                        className={cn(
                          checked && isTarget
                            ? "fill-emerald-500/20 stroke-emerald-500"
                            : checked && isSelected
                              ? "fill-rose-500/20 stroke-rose-500"
                              : "fill-primary/20 stroke-primary",
                        )}
                        strokeWidth="2"
                      />
                    )}

                    <circle cx={cx} cy={cy} r={7.5} className={fillClass} strokeWidth="2" />

                    {showLabel && (
                      <g transform={`translate(${labelX}, ${labelY})`}>
                        <rect
                          x={-badgeHalfW}
                          y={-15}
                          width={badgeHalfW * 2}
                          height={20}
                          rx={6}
                          className={
                            isTarget
                              ? "fill-emerald-600 dark:fill-emerald-500"
                              : "fill-rose-600 dark:fill-rose-500"
                          }
                        />
                        <text
                          x="0"
                          y="-2"
                          textAnchor="middle"
                          className="fill-white text-[11px] font-semibold"
                        >
                          {loc.name}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <p className="text-[11px] text-muted-foreground">{regionMap.sourceLabel}</p>

          {!checked ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                <MapPin className="h-4 w-4 shrink-0" />
                {selectedId ? "Pin selected. Tap Check to see if it is right." : "Tap any pin on the map."}
              </p>
              <Button onClick={handleCheck} disabled={!selectedId} className="min-h-11">
                Check location
              </Button>
            </div>
          ) : (
            <div
              className={cn(
                "space-y-3 rounded-xl border p-4",
                isRight
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : "border-rose-500/40 bg-rose-500/10",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  {isRight ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                  <div className="space-y-1">
                    <p
                      className={cn(
                        "text-sm font-semibold",
                        isRight
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-rose-700 dark:text-rose-300",
                      )}
                    >
                      {isRight
                        ? `Correct! That is ${target.name}.`
                        : `You tapped ${tappedLocation?.name ?? "another place"}. ${target.name} is shown in green.`}
                    </p>
                    <p className="text-sm text-foreground">{target.hint}</p>
                  </div>
                </div>
                <SpeakButton
                  speechId={`map-ans-${target.id}`}
                  text={`${target.name}. ${target.hint}`}
                  label="answer and hint"
                  compact
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={handleTryAgain} className="min-h-11">
                  <RotateCcw className="h-4 w-4" />
                  Try again
                </Button>
                <Button onClick={handleNext} className="min-h-11">
                  Next location
                </Button>
              </div>
            </div>
          )}

          {/* Location switcher pills */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {locations.map((loc, idx) => {
              const done = correctIds.has(loc.id);
              const active = idx === currentIdx;
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => handleSelectTargetIndex(idx)}
                  className={cn(
                    "min-h-8 cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : done
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-border bg-card text-muted-foreground hover:bg-muted",
                  )}
                >
                  {idx + 1}. {done || active ? loc.name : "Place " + (idx + 1)}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

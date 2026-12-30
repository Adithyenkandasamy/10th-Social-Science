"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { CorrectPopCard, DrawTick, WrongShake } from "@/components/animations/feedback";
import { SpeakButton } from "@/components/ui/speak-button";
import indiaRiversGeom from "@/data/maps/india_rivers.json";
import indiaStatesGeom from "@/data/maps/india_states.json";
import tamilNaduGeom from "@/data/maps/tamil_nadu.json";
import worldGeom from "@/data/maps/world.json";
import type { MapDetail, MapId, MapPlace } from "@/lib/api";

interface InteractiveMapCanvasProps {
  mapDetail: MapDetail;
  learnedIds: string[];
  correctIds: string[];
  filterLesson?: string | null;
  initialViewZoom?: number;
  initialCenterPct?: { x: number; y: number } | null;
  onLearnPin: (place: MapPlace) => Promise<void>;
  onTestPin: (
    place: MapPlace,
    tapped: MapPlace,
    triggerEl?: HTMLElement | null,
  ) => Promise<{ correct: boolean; points_delta: number }>;
}

const CATEGORY_COLORS: Record<string, string> = {
  country: "#4F46E5",
  city: "#B45309",
  island: "#0F766E",
  history: "#B45309",
  dam: "#2563EB",
  port: "#0F766E",
  biosphere: "#16A34A",
  state: "#7C3AED",
  river: "#0284C7",
  lake: "#1D4ED8",
  district: "#4F46E5",
  soil: "#B45309",
  forest: "#15803D",
  sanctuary: "#E5484D",
};

function getMapVectors(mapId: MapId) {
  if (mapId === "india_political") {
    return {
      width: indiaStatesGeom.width,
      height: indiaStatesGeom.height,
      shapes: indiaStatesGeom.shapes,
      rivers: [] as { name: string; d: string }[],
      source: indiaStatesGeom.source,
    };
  }
  if (mapId === "india_rivers_lakes") {
    return {
      width: indiaRiversGeom.width,
      height: indiaRiversGeom.height,
      shapes: indiaStatesGeom.shapes,
      rivers: indiaRiversGeom.rivers,
      source: indiaRiversGeom.source,
    };
  }
  if (mapId === "tamil_nadu") {
    return {
      width: tamilNaduGeom.width,
      height: tamilNaduGeom.height,
      shapes: tamilNaduGeom.shapes,
      rivers: tamilNaduGeom.rivers,
      source: tamilNaduGeom.source,
    };
  }
  return {
    width: worldGeom.width,
    height: worldGeom.height,
    shapes: worldGeom.shapes,
    rivers: [] as { name: string; d: string }[],
    source: worldGeom.source,
  };
}

export function InteractiveMapCanvas({
  mapDetail,
  learnedIds,
  correctIds,
  filterLesson = null,
  initialViewZoom = 1,
  initialCenterPct = null,
  onLearnPin,
  onTestPin,
}: InteractiveMapCanvasProps) {
  const vectors = React.useMemo(() => getMapVectors(mapDetail.id), [mapDetail.id]);

  const places = React.useMemo(() => {
    if (!filterLesson) return mapDetail.places;
    const filtered = mapDetail.places.filter((p) => p.lessons.includes(filterLesson));
    return filtered.length > 0 ? filtered : mapDetail.places;
  }, [mapDetail.places, filterLesson]);

  const categories = React.useMemo(
    () => Array.from(new Set(places.map((p) => p.category))),
    [places],
  );

  const [mode, setMode] = React.useState<"learn" | "test">("learn");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const visiblePlaces = React.useMemo(
    () =>
      categoryFilter === "all"
        ? places
        : places.filter((p) => p.category === categoryFilter),
    [places, categoryFilter],
  );

  // Zoom + pan viewBox math
  const [zoom, setZoom] = React.useState<number>(initialViewZoom);
  const [pan, setPan] = React.useState<{ cx: number; cy: number }>(() => {
    if (initialCenterPct) {
      return {
        cx: (initialCenterPct.x / 100) * vectors.width,
        cy: (initialCenterPct.y / 100) * vectors.height,
      };
    }
    return { cx: vectors.width / 2, cy: vectors.height / 2 };
  });

  React.useEffect(() => {
    setZoom(initialViewZoom);
    setPan(
      initialCenterPct
        ? {
            cx: (initialCenterPct.x / 100) * vectors.width,
            cy: (initialCenterPct.y / 100) * vectors.height,
          }
        : { cx: vectors.width / 2, cy: vectors.height / 2 },
    );
    setCategoryFilter("all");
    setSelectedLearnPlace(null);
    setTestIndex(0);
    setTappedId(null);
    setTestResult(null);
  }, [mapDetail.id, initialViewZoom, initialCenterPct, vectors.width, vectors.height]);

  const dragRef = React.useRef<{ active: boolean; x: number; y: number } | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const checkBtnRef = React.useRef<HTMLButtonElement | null>(null);

  const vw = vectors.width / zoom;
  const vh = vectors.height / zoom;
  const vx = Math.max(0, Math.min(vectors.width - vw, pan.cx - vw / 2));
  const vy = Math.max(0, Math.min(vectors.height - vh, pan.cy - vh / 2));

  // Learn mode state
  const [selectedLearnPlace, setSelectedLearnPlace] = React.useState<MapPlace | null>(null);

  // Test mode state
  const [testIndex, setTestIndex] = React.useState(0);
  const [tappedId, setTappedId] = React.useState<string | null>(null);
  const [testResult, setTestResult] = React.useState<{
    correct: boolean;
    points_delta: number;
    tappedName: string;
  } | null>(null);
  const [shakeKey, setShakeKey] = React.useState(0);
  const [mapError, setMapError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) =>
        e.deltaY < 0
          ? Math.min(6, Number((z + 0.35).toFixed(2)))
          : Math.max(1, Number((z - 0.35).toFixed(2))),
      );
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const testTarget = visiblePlaces[testIndex % Math.max(1, visiblePlaces.length)];
  const learnedSet = React.useMemo(() => new Set(learnedIds), [learnedIds]);
  const correctSet = React.useMemo(() => new Set(correctIds), [correctIds]);
  const learnedCount = React.useMemo(
    () => places.filter((p) => learnedSet.has(p.id)).length,
    [places, learnedSet],
  );
  const testedCount = React.useMemo(
    () => places.filter((p) => correctSet.has(p.id)).length,
    [places, correctSet],
  );

  function resetZoom() {
    setZoom(initialViewZoom);
    setPan(
      initialCenterPct
        ? {
            cx: (initialCenterPct.x / 100) * vectors.width,
            cy: (initialCenterPct.y / 100) * vectors.height,
          }
        : { cx: vectors.width / 2, cy: vectors.height / 2 },
    );
  }

  async function handlePinTap(place: MapPlace) {
    setMapError(null);
    if (mode === "learn") {
      setSelectedLearnPlace(place);
      try {
        await onLearnPin(place);
      } catch (err) {
        setMapError(err instanceof Error ? err.message : "Could not save learned place.");
      }
    } else if (!testResult) {
      setTappedId(place.id);
    }
  }

  async function handleCheckTest() {
    if (!testTarget || !tappedId || testResult) return;
    setMapError(null);
    const tappedPlace = places.find((p) => p.id === tappedId) || testTarget;
    try {
      const res = await onTestPin(testTarget, tappedPlace, checkBtnRef.current);
      setTestResult({
        correct: res.correct,
        points_delta: res.points_delta,
        tappedName: tappedPlace.name,
      });
      if (!res.correct) {
        setShakeKey((k) => k + 1);
      }
    } catch (err) {
      setMapError(err instanceof Error ? err.message : "Could not check pin. Please try again.");
    }
  }

  function handleNextTest() {
    setTappedId(null);
    setTestResult(null);
    setTestIndex((i) => (i + 1) % Math.max(1, visiblePlaces.length));
  }

  const pinRadius = Math.max(3.6, 6.2 / Math.sqrt(zoom));
  const fontSize = Math.max(6.5, 10 / Math.sqrt(zoom));

  return (
    <div className="space-y-4">
      {/* Compact Toolbar: Category Filters + Zoom */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E7F3] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#5B6785]">
            {mode === "learn"
              ? `Explored ${learnedCount}/${places.length}`
              : `Tested ${testedCount}/${places.length}`}
          </span>

          {categories.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 border-l border-[#E2E7F3] pl-3">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("all");
                  setTestIndex(0);
                  setTappedId(null);
                  setTestResult(null);
                }}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold ${
                  categoryFilter === "all"
                    ? "bg-[#1E2A4A] text-white"
                    : "bg-[#EFF2F9] text-[#5B6785] hover:bg-[#E2E7F3]"
                }`}
              >
                All ({places.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(cat);
                    setTestIndex(0);
                    setTappedId(null);
                    setTestResult(null);
                  }}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                    categoryFilter === cat
                      ? "text-white"
                      : "bg-[#EFF2F9] text-[#5B6785] hover:bg-[#E2E7F3]"
                  }`}
                  style={
                    categoryFilter === cat
                      ? { backgroundColor: CATEGORY_COLORS[cat] || "#4F46E5" }
                      : undefined
                  }
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
            title="Zoom out"
            className="cursor-pointer rounded-lg border border-[#E2E7F3] bg-white p-2 text-[#1E2A4A] hover:bg-[#F7F8FC]"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-12 text-center text-xs font-bold text-[#5B6785] tabular-nums">
            {zoom.toFixed(1)}×
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(6, Number((z + 0.5).toFixed(2))))}
            title="Zoom in"
            className="cursor-pointer rounded-lg border border-[#E2E7F3] bg-white p-2 text-[#1E2A4A] hover:bg-[#F7F8FC]"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            title="Reset view"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2E7F3] bg-white px-2.5 py-2 text-xs font-semibold text-[#5B6785] hover:bg-[#F7F8FC]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Main Split Workspace: SVG Map + Right Info / Test Panel */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-8 rounded-2xl border border-[#E2E7F3] bg-white p-4">
          <div className="overflow-hidden rounded-xl border border-[#D4DCEB] bg-[#EAF3FC]">
            <svg
              ref={svgRef}
              viewBox={`${vx} ${vy} ${vw} ${vh}`}
              onPointerDown={(e) => {
                if (zoom <= 1) return;
                dragRef.current = { active: true, x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!dragRef.current?.active || !svgRef.current) return;
                const rect = svgRef.current.getBoundingClientRect();
                const dx = ((e.clientX - dragRef.current.x) / rect.width) * vw;
                const dy = ((e.clientY - dragRef.current.y) / rect.height) * vh;
                dragRef.current = { active: true, x: e.clientX, y: e.clientY };
                setPan((p) => ({
                  cx: Math.max(vw / 2, Math.min(vectors.width - vw / 2, p.cx - dx)),
                  cy: Math.max(vh / 2, Math.min(vectors.height - vh / 2, p.cy - dy)),
                }));
              }}
              onPointerUp={() => {
                dragRef.current = null;
              }}
              onPointerLeave={() => {
                dragRef.current = null;
              }}
              role="img"
              aria-label={mapDetail.title}
              className={`block max-h-[600px] w-full select-none ${
                zoom > 1 ? "cursor-grab active:cursor-grabbing" : ""
              }`}
            >
              <rect x="0" y="0" width={vectors.width} height={vectors.height} fill="#EAF3FC" />

              <g fill="#FFFFFF" stroke="#94A3B8" strokeWidth={0.8 / Math.sqrt(zoom)}>
                {vectors.shapes.map((s) => (
                  <path key={s.name} d={s.d}>
                    <title>{s.name}</title>
                  </path>
                ))}
              </g>

              {vectors.rivers.length > 0 && (
                <g
                  fill="none"
                  stroke="#0284C7"
                  strokeWidth={2 / Math.sqrt(zoom)}
                  strokeLinecap="round"
                >
                  {vectors.rivers.map((r) => (
                    <path key={r.name} d={r.d}>
                      <title>{r.name}</title>
                    </path>
                  ))}
                </g>
              )}

              {/* Map Pins */}
              {visiblePlaces.map((place) => {
                const px = (place.x / 100) * vectors.width;
                const py = (place.y / 100) * vectors.height;
                const baseColor = CATEGORY_COLORS[place.category] || "#4F46E5";
                const isLearnSelected = mode === "learn" && selectedLearnPlace?.id === place.id;
                const isTestSelected = mode === "test" && tappedId === place.id;
                const isTarget = mode === "test" && testTarget?.id === place.id;
                const isRevealedRight = Boolean(testResult && isTarget);
                const isRevealedWrong = Boolean(
                  testResult && !testResult.correct && isTestSelected,
                );

                let fill = baseColor;
                if (mode === "test") {
                  if (isRevealedRight) fill = "#16A34A";
                  else if (isRevealedWrong) fill = "#E5484D";
                  else if (isTestSelected) fill = "#4F46E5";
                  else if (correctSet.has(place.id)) fill = "#16A34A";
                  else fill = "#64748B";
                }

                const showLabel =
                  isLearnSelected ||
                  isRevealedRight ||
                  isRevealedWrong;

                return (
                  <g
                    key={place.id}
                    role="button"
                    tabIndex={0}
                    aria-label={mode === "learn" ? place.name : `Map pin`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handlePinTap(place);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        void handlePinTap(place);
                      }
                    }}
                    className="cursor-pointer"
                  >
                    <circle cx={px} cy={py} r={pinRadius * 2.1} fill="transparent" />

                    {(isLearnSelected || isTestSelected || isRevealedRight) && (
                      <motion.circle
                        cx={px}
                        cy={py}
                        r={pinRadius * 1.9}
                        initial={{ scale: 0.7, opacity: 0.4 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.2 }}
                        fill={isRevealedRight ? "#16A34A22" : "#4F46E522"}
                        stroke={isRevealedRight ? "#16A34A" : "#4F46E5"}
                        strokeWidth={1.5 / Math.sqrt(zoom)}
                      />
                    )}

                    <circle
                      cx={px}
                      cy={py}
                      r={pinRadius}
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth={1.5 / Math.sqrt(zoom)}
                    />

                    {showLabel && (() => {
                      const boxW = place.name.length * fontSize * 0.68 + 16;
                      const halfW = boxW / 2;
                      const labelX = Math.max(halfW + 4, Math.min(vectors.width - halfW - 4, px));
                      const placeBelow = py - pinRadius * 2.2 - fontSize * 1.4 < vy;
                      const labelY = placeBelow
                        ? py + pinRadius * 2.2 + fontSize * 1.3
                        : py - pinRadius * 2.2;
                      return (
                        <g transform={`translate(${labelX}, ${labelY})`}>
                          <rect
                            x={-halfW}
                            y={-fontSize * 1.3}
                            width={boxW}
                            height={fontSize * 1.5}
                            rx={4 / Math.sqrt(zoom)}
                            fill={isRevealedRight ? "#16A34A" : isRevealedWrong ? "#E5484D" : "#1E2A4A"}
                          />
                          <text
                            x={0}
                            y={-fontSize * 0.25}
                            textAnchor="middle"
                            fontSize={fontSize}
                            fontWeight="700"
                            fill="#FFFFFF"
                          >
                            {place.name}
                          </text>
                        </g>
                      );
                    })()}
                  </g>
                );
              })}
            </svg>
          </div>
          <p className="mt-2.5 text-xs text-[#5B6785]">
            Source: {vectors.source}. Scroll or click + / - to zoom; drag to pan.
          </p>
        </div>

        {/* Right Side Control & Explanation Panel */}
        <div className="col-span-4 space-y-4">
          {mapError && (
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#E5484D]">
              {mapError}
            </div>
          )}
          {mode === "learn" ? (
            <div className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0F766E]">
                <Compass className="h-4 w-4" />
                <span>Learn Mode</span>
              </div>

              {selectedLearnPlace ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase text-white"
                        style={{
                          backgroundColor:
                            CATEGORY_COLORS[selectedLearnPlace.category] || "#4F46E5",
                        }}
                      >
                        {selectedLearnPlace.category}
                      </span>
                      <h3 className="mt-2 text-xl font-bold text-[#1E2A4A]">
                        {selectedLearnPlace.name}
                      </h3>
                    </div>
                    <SpeakButton
                      speechId={`map-learn-${selectedLearnPlace.id}`}
                      text={`${selectedLearnPlace.name}. ${selectedLearnPlace.fact}`}
                      label={selectedLearnPlace.name}
                      compact
                    />
                  </div>
                  <p className="text-sm leading-relaxed text-[#475569]">
                    {selectedLearnPlace.fact}
                  </p>
                  {selectedLearnPlace.page > 0 && (
                    <p className="text-xs font-medium text-[#5B6785]">
                      Textbook page {selectedLearnPlace.page}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm leading-relaxed text-[#5B6785]">
                  Tap any pin on the map (or choose a place below) to see its name and short note.
                </p>
              )}

              <div className="border-t border-[#E2E7F3] pt-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#5B6785]">
                  Places ({visiblePlaces.length})
                </p>
                <div className="flex max-h-72 flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {visiblePlaces.map((p) => {
                    const active = selectedLearnPlace?.id === p.id;
                    const seen = learnedSet.has(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedLearnPlace(p);
                          setPan({
                            cx: (p.x / 100) * vectors.width,
                            cy: (p.y / 100) * vectors.height,
                          });
                          void onLearnPin(p);
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                          active
                            ? "border-[#4F46E5] bg-[#4F46E5] text-white"
                            : seen
                              ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#16A34A]"
                              : "border-[#E2E7F3] bg-[#F7F8FC] text-[#1E2A4A] hover:bg-[#EEF0FA]"
                        }`}
                      >
                        {seen && !active && <CheckCircle2 className="h-3 w-3" />}
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[#E2E7F3] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setMode("test");
                    setTappedId(null);
                    setTestResult(null);
                  }}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#4F46E5] text-sm font-semibold text-white hover:bg-[#4338CA]"
                >
                  <span>Check yourself on map</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setMode("learn");
                    setTappedId(null);
                    setTestResult(null);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#5B6785] hover:text-[#4F46E5]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to explore</span>
                </button>
                <span className="text-xs font-semibold text-[#5B6785]">
                  {testedCount}/{places.length} done
                </span>
              </div>

              {testTarget ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#4F46E5]">
                      Place {(testIndex % visiblePlaces.length) + 1} of {visiblePlaces.length}
                    </span>
                    <SpeakButton
                      speechId={`map-test-${testTarget.id}`}
                      text={`Find ${testTarget.name}`}
                      label={testTarget.name}
                      compact
                    />
                  </div>

                  <div>
                    <p className="text-xs font-medium text-[#5B6785]">Tap this place on the map:</p>
                    <h3 className="mt-1 text-2xl font-bold text-[#1E2A4A]">{testTarget.name}</h3>
                  </div>

                  {!testResult ? (
                    <div className="space-y-3">
                      <p className="text-sm text-[#5B6785]">
                        {tappedId
                          ? "Pin selected. Click Check Answer below."
                          : "Click a pin on the SVG map."}
                      </p>
                      <button
                        ref={checkBtnRef}
                        type="button"
                        disabled={!tappedId}
                        onClick={handleCheckTest}
                        className="h-11 w-full cursor-pointer rounded-xl bg-[#4F46E5] text-sm font-semibold text-white hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Check Answer
                      </button>
                    </div>
                  ) : testResult.correct ? (
                    <CorrectPopCard
                      popping
                      className="space-y-3 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-4"
                    >
                      <div className="flex items-center gap-2 font-bold text-[#16A34A]">
                        <DrawTick />
                        <span>
                          Correct! {testResult.points_delta > 0 ? `+${testResult.points_delta} pts` : ""}
                        </span>
                      </div>
                      <p className="text-sm text-[#1E2A4A]">{testTarget.fact}</p>
                      <button
                        type="button"
                        onClick={handleNextTest}
                        className="h-10 w-full cursor-pointer rounded-xl bg-[#16A34A] text-sm font-semibold text-white hover:bg-[#15803D]"
                      >
                        Next Place →
                      </button>
                    </CorrectPopCard>
                  ) : (
                    <WrongShake shakeKey={shakeKey}>
                      <div className="space-y-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4">
                        <p className="text-sm font-bold text-[#E5484D]">
                          You tapped {testResult.tappedName}. The right place ({testTarget.name}) now glows green.
                        </p>
                        <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-sm text-[#16A34A]">
                          <span className="font-bold">{testTarget.name}:</span> {testTarget.fact}
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setTappedId(null);
                              setTestResult(null);
                            }}
                            className="h-10 flex-1 cursor-pointer rounded-xl border border-[#E2E7F3] bg-white text-sm font-semibold text-[#1E2A4A]"
                          >
                            Try again (+5)
                          </button>
                          <button
                            type="button"
                            onClick={handleNextTest}
                            className="h-10 flex-1 cursor-pointer rounded-xl bg-[#4F46E5] text-sm font-semibold text-white"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    </WrongShake>
                  )}
                </>
              ) : (
                <p className="text-sm text-[#5B6785]">No places match this filter.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import * as React from "react";
import { Globe2, MapPin } from "lucide-react";
import { useAuth } from "@/components/auth-context";
import { InteractiveMapCanvas } from "@/components/maps/InteractiveMapCanvas";
import {
  checkMapPlace,
  fetchMapDetail,
  fetchMapsList,
  type MapDetail,
  type MapId,
  type MapPlace,
  type MapSummary,
} from "@/lib/api";

interface QueuedMapCheck {
  mapId: MapId;
  payload: { action: "learn" | "test"; place_id: string; tapped_id?: string };
  animated: boolean;
  triggerEl?: HTMLElement | null;
}

export default function MapsWorkspacePage() {
  const { points, setPointsDirect, awardPointsAnimation } = useAuth();
  const [summaries, setSummaries] = React.useState<MapSummary[]>([]);
  const [activeMapId, setActiveMapId] = React.useState<MapId>("world");
  const [detail, setDetail] = React.useState<MapDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const detailRef = React.useRef<MapDetail | null>(null);
  const pointsRef = React.useRef(points);
  pointsRef.current = points;
  const activeMapRef = React.useRef<MapId>(activeMapId);
  activeMapRef.current = activeMapId;
  const mapQueueRef = React.useRef<QueuedMapCheck[]>([]);
  const mapFlushingRef = React.useRef(false);

  React.useEffect(() => {
    fetchMapsList()
      .then((list) => setSummaries(list))
      .catch(() => {});
  }, []);

  async function flushMapQueue() {
    if (mapFlushingRef.current || mapQueueRef.current.length === 0) return;
    mapFlushingRef.current = true;
    try {
      while (mapQueueRef.current.length > 0) {
        const head = mapQueueRef.current[0];
        const res = await checkMapPlace(head.mapId, head.payload);
        mapQueueRef.current.shift();
        if (!head.animated && res.points_delta > 0) {
          awardPointsAnimation(res.points_delta, head.triggerEl);
        }
        const remainingForMap = mapQueueRef.current.some((q) => q.mapId === head.mapId);
        if (!remainingForMap) {
          if (activeMapRef.current === head.mapId) {
            setDetail((prev) => {
              if (!prev || prev.id !== head.mapId) return prev;
              const updated = { ...prev, progress: res.progress };
              detailRef.current = updated;
              return updated;
            });
          }
          setSummaries((prev) =>
            prev.map((s) =>
              s.id === head.mapId
                ? {
                    ...s,
                    learned_count: res.progress.learned_ids.length,
                    tested_count: res.progress.correct_ids.length,
                  }
                : s,
            ),
          );
        }
        if (mapQueueRef.current.length === 0) {
          setPointsDirect(res.user_points);
        }
      }
    } catch {
      // Clear failed head or stop flushing cleanly; optimistic UI stays responsive
      mapQueueRef.current.shift();
    } finally {
      mapFlushingRef.current = false;
      if (mapQueueRef.current.length > 0) {
        void flushMapQueue();
      }
    }
  }

  const loadMap = React.useCallback((mapId: MapId) => {
    setLoading(true);
    setError(null);
    return fetchMapDetail(mapId)
      .then((d) => {
        detailRef.current = d;
        setDetail(d);
      })
      .catch((err) => {
        detailRef.current = null;
        setDetail(null);
        setError(err instanceof Error ? err.message : "Could not load map.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchMapDetail(activeMapId)
      .then((d) => {
        if (active) {
          detailRef.current = d;
          setDetail(d);
        }
      })
      .catch((err) => {
        if (active) {
          detailRef.current = null;
          setDetail(null);
          setError(err instanceof Error ? err.message : "Could not load map.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeMapId]);

  return (
    <div className="space-y-6">
      <section className="flex items-center justify-between rounded-2xl border border-[#E2E7F3] bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0F766E]">
            <Globe2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#1E2A4A]">Interactive Textbook Maps</h1>
            <p className="text-sm text-[#5B6785]">
              Learn places by tapping pins, then switch to Test Mode (+10 pts first try, +5 pts retry).
            </p>
          </div>
        </div>
      </section>

      {/* 4 Compulsory Maps Selector */}
      <div className="grid grid-cols-4 gap-3">
        {summaries.map((m) => {
          const active = m.id === activeMapId;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setActiveMapId(m.id)}
              className={`cursor-pointer rounded-2xl border p-4 text-left transition-all ${
                active
                  ? "border-[#4F46E5] bg-[#4F46E5] text-white shadow-sm"
                  : "border-[#E2E7F3] bg-white text-[#1E2A4A] hover:border-[#4F46E5]/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <MapPin className={`h-4 w-4 ${active ? "text-white" : "text-[#0F766E]"}`} />
                <span
                  className={`text-xs font-bold tabular-nums ${
                    active ? "text-white/90" : "text-[#5B6785]"
                  }`}
                >
                  {m.tested_count}/{m.place_count}
                </span>
              </div>
              <p className="mt-2 text-sm font-bold leading-snug">{m.title}</p>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="h-[520px] animate-pulse rounded-2xl bg-[#EFF2F9]" />
      ) : error || !detail ? (
        <div className="flex items-center justify-between rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-6 text-sm font-semibold text-[#E5484D]">
          <span>{error || "Could not load map."}</span>
          <button
            type="button"
            onClick={() => void loadMap(activeMapId)}
            className="cursor-pointer rounded-xl bg-white px-4 py-2 text-xs font-bold text-[#1E2A4A] border border-[#E2E7F3]"
          >
            Retry
          </button>
        </div>
      ) : (
        <InteractiveMapCanvas
          mapDetail={detail}
          learnedIds={detail.progress.learned_ids}
          correctIds={detail.progress.correct_ids}
          onLearnPin={(place: MapPlace) => {
            const cur = detailRef.current;
            if (cur && !cur.progress.learned_ids.includes(place.id)) {
              const nextLearned = [...cur.progress.learned_ids, place.id];
              const nextDetail = {
                ...cur,
                progress: { ...cur.progress, learned_ids: nextLearned },
              };
              detailRef.current = nextDetail;
              setDetail(nextDetail);
              setSummaries((prev) =>
                prev.map((s) =>
                  s.id === activeMapId ? { ...s, learned_count: nextLearned.length } : s,
                ),
              );
            }
            mapQueueRef.current.push({
              mapId: activeMapId,
              payload: { action: "learn", place_id: place.id },
              animated: false,
            });
            void flushMapQueue();
          }}
          onTestPin={(place: MapPlace, tapped: MapPlace, el) => {
            const ok = place.id === tapped.id;
            const cur = detailRef.current;
            let optimisticDelta = 0;
            if (cur) {
              const prior = Number(cur.progress.attempts[place.id] ?? 0);
              const alreadyCorrect = cur.progress.correct_ids.includes(place.id);
              if (ok && !alreadyCorrect) {
                optimisticDelta = prior === 0 ? 10 : 5;
              }
              const nextAttempts = { ...cur.progress.attempts, [place.id]: prior + 1 };
              const nextCorrect =
                ok && !alreadyCorrect
                  ? [...cur.progress.correct_ids, place.id]
                  : cur.progress.correct_ids;
              const nextDetail = {
                ...cur,
                progress: {
                  ...cur.progress,
                  attempts: nextAttempts,
                  correct_ids: nextCorrect,
                },
              };
              detailRef.current = nextDetail;
              setDetail(nextDetail);
              setSummaries((prev) =>
                prev.map((s) =>
                  s.id === activeMapId ? { ...s, tested_count: nextCorrect.length } : s,
                ),
              );
              if (optimisticDelta > 0) {
                const nextPts = pointsRef.current + optimisticDelta;
                pointsRef.current = nextPts;
                setPointsDirect(nextPts);
                awardPointsAnimation(optimisticDelta, el);
              }
            }
            mapQueueRef.current.push({
              mapId: activeMapId,
              payload: { action: "test", place_id: place.id, tapped_id: tapped.id },
              animated: optimisticDelta > 0,
              triggerEl: el,
            });
            void flushMapQueue();
            return { correct: ok, points_delta: optimisticDelta };
          }}
        />
      )}
    </div>
  );
}

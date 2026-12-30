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

export default function MapsWorkspacePage() {
  const { setPointsDirect, awardPointsAnimation } = useAuth();
  const [summaries, setSummaries] = React.useState<MapSummary[]>([]);
  const [activeMapId, setActiveMapId] = React.useState<MapId>("world");
  const [detail, setDetail] = React.useState<MapDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    fetchMapsList()
      .then((list) => setSummaries(list))
      .catch(() => {});
  }, []);

  const loadMap = React.useCallback((mapId: MapId) => {
    setLoading(true);
    setError(null);
    return fetchMapDetail(mapId)
      .then((d) => {
        setDetail(d);
      })
      .catch((err) => {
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
        if (active) setDetail(d);
      })
      .catch((err) => {
        if (active) {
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
          onLearnPin={async (place: MapPlace) => {
            const res = await checkMapPlace(activeMapId, {
              action: "learn",
              place_id: place.id,
            });
            setDetail((prev) => (prev ? { ...prev, progress: res.progress } : prev));
            setSummaries((prev) =>
              prev.map((s) =>
                s.id === activeMapId
                  ? { ...s, learned_count: res.progress.learned_ids.length }
                  : s,
              ),
            );
          }}
          onTestPin={async (place: MapPlace, tapped: MapPlace, el) => {
            const res = await checkMapPlace(activeMapId, {
              action: "test",
              place_id: place.id,
              tapped_id: tapped.id,
            });
            setDetail((prev) => (prev ? { ...prev, progress: res.progress } : prev));
            setPointsDirect(res.user_points);
            if (res.points_delta > 0) awardPointsAnimation(res.points_delta, el);
            setSummaries((prev) =>
              prev.map((s) =>
                s.id === activeMapId
                  ? { ...s, tested_count: res.progress.correct_ids.length }
                  : s,
              ),
            );
            return { correct: res.correct, points_delta: res.points_delta };
          }}
        />
      )}
    </div>
  );
}

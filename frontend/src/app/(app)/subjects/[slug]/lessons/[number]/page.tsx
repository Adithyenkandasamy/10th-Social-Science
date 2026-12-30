"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Compass,
  Layers,
  ListChecks,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { LessonStarsBanner } from "@/components/animations/feedback";
import { useAuth } from "@/components/auth-context";
import { FiveMarkPanel } from "@/components/lesson/FiveMarkPanel";
import { LearnPanel } from "@/components/lesson/LearnPanel";
import { OneMarkPanel } from "@/components/lesson/OneMarkPanel";
import { TimelinePanel } from "@/components/lesson/TimelinePanel";
import { TwoMarkPanel } from "@/components/lesson/TwoMarkPanel";
import { InteractiveMapCanvas } from "@/components/maps/InteractiveMapCanvas";
import {
  checkMapPlace,
  fetchLessonDetail,
  fetchMapDetail,
  saveLessonProgress,
  type LessonDetail,
  type LessonProgressState,
  type MapDetail,
  type MapPlace,
} from "@/lib/api";
import { getSubjectTheme } from "@/lib/subjects";

type LessonTab = "learn" | "one_mark" | "two_mark" | "five_mark" | "timeline" | "map";

interface QueuedSave {
  payload: Record<string, unknown>;
  triggerEl?: HTMLElement | null;
  resolve: (result: { points_delta: number }) => void;
  settled: boolean;
}

export default function LessonWorkspacePage() {
  const params = useParams<{ slug: string; number: string }>();
  const subjectSlug = String(params?.slug || "history").toLowerCase();
  const lessonNumber = Number(params?.number || 1);
  const theme = getSubjectTheme(subjectSlug);

  const { setPointsDirect, awardPointsAnimation } = useAuth();

  const [lesson, setLesson] = React.useState<LessonDetail | null>(null);
  const [progress, setProgress] = React.useState<LessonProgressState | null>(null);
  const [worldMap, setWorldMap] = React.useState<MapDetail | null>(null);
  const [tab, setTab] = React.useState<LessonTab>("learn");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [saveStatus, setSaveStatus] = React.useState<"idle" | "saving" | "saved" | "error">("idle");
  const [pendingCount, setPendingCount] = React.useState(0);

  const queueRef = React.useRef<QueuedSave[]>([]);
  const flushingRef = React.useRef(false);
  const sessionTokenRef = React.useRef(0);

  React.useEffect(() => {
    let active = true;
    const token = ++sessionTokenRef.current;
    setLoading(true);
    setError(null);
    for (const item of queueRef.current) {
      if (!item.settled) {
        item.settled = true;
        item.resolve({ points_delta: 0 });
      }
    }
    queueRef.current = [];
    flushingRef.current = false;
    setPendingCount(0);
    setSaveStatus("idle");

    Promise.all([
      fetchLessonDetail(subjectSlug, lessonNumber),
      fetchMapDetail("world").catch(() => null),
    ])
      .then(([data, mapData]) => {
        if (!active || sessionTokenRef.current !== token) return;
        setLesson(data);
        setProgress(data.progress);
        setWorldMap(mapData);
        if (typeof data.progress?.user_points === "number" && data.progress.user_points > 0) {
          setPointsDirect(data.progress.user_points);
        }
      })
      .catch((err) => {
        if (!active || sessionTokenRef.current !== token) return;
        setError(err instanceof Error ? err.message : "Could not load this lesson.");
      })
      .finally(() => {
        if (active && sessionTokenRef.current === token) setLoading(false);
      });

    return () => {
      active = false;
      sessionTokenRef.current += 1;
    };
  }, [subjectSlug, lessonNumber, setPointsDirect]);

  async function flushQueue(): Promise<void> {
    if (flushingRef.current) return;
    if (queueRef.current.length === 0) {
      setPendingCount(0);
      return;
    }
    const token = sessionTokenRef.current;
    flushingRef.current = true;
    setSaveStatus("saving");

    try {
      while (queueRef.current.length > 0 && sessionTokenRef.current === token) {
        const head = queueRef.current[0];
        try {
          const res = await saveLessonProgress(subjectSlug, lessonNumber, head.payload);
          if (sessionTokenRef.current !== token) return;
          setProgress(res);
          setPointsDirect(res.user_points);
          queueRef.current.shift();
          setPendingCount(queueRef.current.length);
          const delta = res.points_delta ?? 0;
          if (delta > 0) {
            awardPointsAnimation(delta, head.triggerEl);
          }
          if (!head.settled) {
            head.settled = true;
            head.resolve({ points_delta: delta });
          }
        } catch {
          if (sessionTokenRef.current !== token) return;
          setPendingCount(queueRef.current.length);
          setSaveStatus("error");
          if (!head.settled) {
            head.settled = true;
            head.resolve({ points_delta: 0 });
          }
          return;
        }
      }

      if (sessionTokenRef.current === token) {
        setPendingCount(0);
        setSaveStatus("saved");
      }
    } finally {
      if (sessionTokenRef.current === token) {
        flushingRef.current = false;
      }
    }
  }

  function sendProgress(
    payload: Record<string, unknown>,
    triggerEl?: HTMLElement | null,
  ): Promise<{ points_delta: number }> {
    return new Promise((resolve) => {
      queueRef.current.push({ payload, triggerEl, resolve, settled: false });
      setPendingCount(queueRef.current.length);
      void flushQueue();
    });
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-2xl bg-[#EFF2F9]" />
        <div className="h-96 animate-pulse rounded-2xl bg-[#EFF2F9]" />
      </div>
    );
  }

  if (error || !lesson || !progress) {
    return (
      <div className="space-y-4">
        <Link
          href={`/subjects/${subjectSlug}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5B6785]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {theme.name}
        </Link>
        <div className="rounded-2xl border border-[#E2E7F3] bg-white p-8">
          <h1 className="text-xl font-bold text-[#1E2A4A]">Lesson unavailable</h1>
          <p className="mt-1 text-sm text-[#5B6785]">{error || "Could not load lesson."}</p>
        </div>
      </div>
    );
  }

  const twoMarkQs = lesson.written.filter((w) => w.marks === 2);
  const fiveMarkQs = lesson.written.filter((w) => w.marks === 5);
  const hasMap = Boolean(lesson.map && lesson.map.locations.length > 0 && worldMap);
  const lessonFilterKey = `${subjectSlug}-${String(lessonNumber).padStart(2, "0")}`;

  const tabs: {
    id: LessonTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "learn", label: "Learn", icon: BookOpen },
    { id: "one_mark", label: "1 Mark", icon: CheckCircle2 },
    { id: "two_mark", label: "2 Marks", icon: Layers },
    { id: "five_mark", label: "5 Marks", icon: ListChecks },
    { id: "timeline", label: "Timeline", icon: CalendarClock },
    ...(hasMap ? [{ id: "map" as const, label: "Map", icon: Compass }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href={`/subjects/${subjectSlug}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5B6785] hover:text-[#1E2A4A]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {theme.name}
        </Link>

        {saveStatus === "saving" && (
          <span className="rounded-full bg-[#EEF0FA] px-3 py-1 text-xs font-bold text-[#4F46E5]">
            Saving...
          </span>
        )}
        {saveStatus === "saved" && pendingCount === 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-3 py-1 text-xs font-bold text-[#16A34A]">
            <Check className="h-3.5 w-3.5" />
            Saved
          </span>
        )}
        {(saveStatus === "error" || pendingCount > 0) && saveStatus !== "saving" && (
          <button
            type="button"
            onClick={() => void flushQueue()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-1 text-xs font-bold text-[#E5484D]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Not saved{pendingCount > 1 ? ` (${pendingCount})` : ""}, retry
          </button>
        )}
      </div>

      {/* Lesson Hero + Animated Stars */}
      <section className="rounded-2xl border border-[#E2E7F3] bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <span
                className="rounded-full px-3 py-1 text-xs font-bold"
                style={theme.badgeStyle}
              >
                {theme.name} · Lesson {lesson.number}
              </span>
              {lesson.page_range && (
                <span className="text-xs font-medium text-[#5B6785]">
                  Textbook pages {lesson.page_range.book_start}–{lesson.page_range.book_end}
                </span>
              )}
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-[#1E2A4A]">{lesson.title}</h1>
          </div>

          <div className="flex items-center gap-4">
            <Link
              href={`/test?subject=${subjectSlug}&lesson=${lessonNumber}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#4F46E5] bg-[#EEF0FA] px-4 py-2 text-xs font-bold text-[#4F46E5] hover:bg-[#4F46E5] hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Take Lesson Test
            </Link>
            <div className="text-right">
              <p className="text-2xl font-bold tabular-nums text-[#4F46E5]">
                {progress.total_pct}%
              </p>
              <p className="text-[11px] font-semibold text-[#5B6785]">Lesson score</p>
            </div>
          </div>
        </div>

        <LessonStarsBanner stars={progress.stars} details={progress.star_details} />
      </section>

      {/* Mode Tabs */}
      <div className="flex items-center gap-2.5">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition-colors ${
                active
                  ? "border-[#4F46E5] bg-[#4F46E5] text-white shadow-sm"
                  : "border-[#E2E7F3] bg-white text-[#1E2A4A] hover:bg-[#EEF0FA]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === "learn" && (
        <LearnPanel
          subject={subjectSlug}
          lessonNumber={lessonNumber}
          sections={lesson.sections}
          words={lesson.words}
          completedSections={progress.completed_sections}
          accentColor={theme.hex}
          onCompleteSection={async (secId, idx) => {
            await sendProgress({ completed_section_id: secId, completed_section_index: idx });
          }}
          onNextStage={() => setTab("one_mark")}
        />
      )}

      {tab === "one_mark" && (
        <OneMarkPanel
          mcq={lesson.mcq}
          fill={lesson.fill}
          statements={lesson.statements}
          match={lesson.match}
          studiedFirst={progress.one_mark_studied}
          practiceState={progress.practice_state}
          onMarkStudied={async () => {
            await sendProgress({ one_mark_studied: true });
          }}
          onAnswer={async (payload, el) => sendProgress({ practice_answer: payload }, el)}
          onNextStage={() => setTab("two_mark")}
        />
      )}

      {tab === "two_mark" && (
        <TwoMarkPanel
          questions={twoMarkQs}
          twoMarkState={progress.two_mark_state}
          onAction={async (payload, el) => sendProgress({ two_mark_action: payload }, el)}
          onNextStage={() => setTab("five_mark")}
        />
      )}

      {tab === "five_mark" && (
        <FiveMarkPanel
          questions={fiveMarkQs}
          fiveMarkState={progress.five_mark_state}
          onStep={async (payload, el) => sendProgress({ five_mark_action: payload }, el)}
          onNextStage={() => setTab("timeline")}
        />
      )}

      {tab === "timeline" && (
        <TimelinePanel
          timeline={lesson.timeline}
          rememberState={progress.remember_state}
          onExplore={async (id) => {
            await sendProgress({ timeline_explored_id: id });
          }}
          onMatchDone={async (ok, el) =>
            sendProgress({ timeline_match_done: ok, timeline_match_correct: ok }, el)
          }
          onOrderDone={async (ok, el) =>
            sendProgress({ timeline_order_done: ok, timeline_order_correct: ok }, el)
          }
          onNextStage={hasMap ? () => setTab("map") : undefined}
        />
      )}

      {tab === "map" && hasMap && worldMap && (() => {
        const lessonLocs = lesson.map?.locations || [];
        const locByName = new Map(lessonLocs.map((loc) => [loc.name.toLowerCase(), loc]));
        const scopedPlaces = worldMap.places.filter((p) => locByName.has(p.name.toLowerCase()));
        const scopedWorldMap: MapDetail = {
          ...worldMap,
          places: scopedPlaces.length > 0 ? scopedPlaces : worldMap.places,
        };
        const correctLocIds = new Set(progress.map_state.correct_ids);
        const syncedCorrectWorldIds = scopedWorldMap.places
          .filter((p) => {
            const loc = locByName.get(p.name.toLowerCase());
            return loc ? correctLocIds.has(loc.id) : false;
          })
          .map((p) => p.id);

        return (
          <InteractiveMapCanvas
            mapDetail={scopedWorldMap}
            learnedIds={worldMap.progress.learned_ids}
            correctIds={syncedCorrectWorldIds}
            filterLesson={lessonFilterKey}
            initialViewZoom={2.5}
            initialCenterPct={{ x: 54, y: 26 }}
            onLearnPin={async (place: MapPlace) => {
              const res = await checkMapPlace("world", {
                action: "learn",
                place_id: place.id,
              });
              setWorldMap((prev) => (prev ? { ...prev, progress: res.progress } : prev));
            }}
            onTestPin={async (place: MapPlace, tapped: MapPlace, el) => {
              const lessonLoc = locByName.get(place.name.toLowerCase());
              const tappedLoc = locByName.get(tapped.name.toLowerCase());
              const ok = place.id === tapped.id;
              const res = lessonLoc
                ? await sendProgress(
                    {
                      map_check: {
                        location_id: lessonLoc.id,
                        tapped_id: ok ? lessonLoc.id : tappedLoc?.id || "other",
                      },
                    },
                    el,
                  )
                : { points_delta: 0 };
              return { correct: ok, points_delta: res.points_delta };
            }}
          />
        );
      })()}
    </div>
  );
}

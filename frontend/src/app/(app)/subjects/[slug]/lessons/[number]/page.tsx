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
  animated: boolean;
}

function awardOptimisticPoints(
  pointsAwarded: Record<string, number>,
  key: string,
  isCorrect: boolean,
  priorAttempts: number,
): number {
  if (!isCorrect) return 0;
  if (Number(pointsAwarded[key] || 0) > 0) return 0;
  const pts = priorAttempts === 0 ? 10 : 5;
  pointsAwarded[key] = pts;
  return pts;
}

function applyOptimisticProgress(
  lesson: LessonDetail,
  prev: LessonProgressState,
  payload: Record<string, unknown>,
): LessonProgressState {
  const completedSections = [...prev.completed_sections];
  const pointsAwarded = { ...(prev.points_awarded || {}) };
  const practiceState = {
    answers: { ...(prev.practice_state?.answers || {}) },
    need_again: [...(prev.practice_state?.need_again || [])],
  };
  const twoMarkState = {
    flashcards_known: [...(prev.two_mark_state?.flashcards_known || [])],
    bowl_solved: [...(prev.two_mark_state?.bowl_solved || [])],
    bowl_attempts: { ...(prev.two_mark_state?.bowl_attempts || {}) },
  };
  const fiveMarkState = {
    studied_ids: [...(prev.five_mark_state?.studied_ids || [])],
    match_done: [...(prev.five_mark_state?.match_done || [])],
    choose_done: [...(prev.five_mark_state?.choose_done || [])],
    arrange_done: [...(prev.five_mark_state?.arrange_done || [])],
    attempts: { ...(prev.five_mark_state?.attempts || {}) },
  };
  const rememberState = {
    timeline_explored: [...(prev.remember_state?.timeline_explored || [])],
    timeline_match_done: Boolean(prev.remember_state?.timeline_match_done),
    timeline_order_done: Boolean(prev.remember_state?.timeline_order_done),
    timeline_attempts: { ...(prev.remember_state?.timeline_attempts || {}) },
  };
  const mapState = {
    checked_ids: [...(prev.map_state?.checked_ids || [])],
    correct_ids: [...(prev.map_state?.correct_ids || [])],
    attempts: { ...(prev.map_state?.attempts || {}) },
    completed: Boolean(prev.map_state?.completed),
  };
  let oneMarkStudied = prev.one_mark_studied;
  let delta = 0;

  if (typeof payload.completed_section_id === "string") {
    if (!completedSections.includes(payload.completed_section_id)) {
      completedSections.push(payload.completed_section_id);
    }
  }

  if (payload.one_mark_studied === true) {
    oneMarkStudied = true;
  }

  if (payload.practice_answer && typeof payload.practice_answer === "object") {
    const pa = payload.practice_answer as {
      question_id: string;
      kind: string;
      answer: string;
      is_correct: boolean;
    };
    const prior = Number(practiceState.answers[pa.question_id]?.attempts || 0);
    practiceState.answers[pa.question_id] = {
      answer: pa.answer,
      correct: pa.is_correct,
      attempts: prior + 1,
    };
    delta += awardOptimisticPoints(pointsAwarded, `practice:${pa.question_id}`, pa.is_correct, prior);
  }

  if (payload.two_mark_action && typeof payload.two_mark_action === "object") {
    const tm = payload.two_mark_action as {
      question_id: string;
      mode: "flashcard" | "bowl";
      is_correct: boolean;
    };
    if (tm.mode === "flashcard") {
      if (!twoMarkState.flashcards_known.includes(tm.question_id)) {
        twoMarkState.flashcards_known.push(tm.question_id);
      }
    } else {
      const prior = Number(twoMarkState.bowl_attempts[tm.question_id] || 0);
      twoMarkState.bowl_attempts[tm.question_id] = prior + 1;
      delta += awardOptimisticPoints(
        pointsAwarded,
        `2m-bowl:${tm.question_id}`,
        tm.is_correct,
        prior,
      );
      if (tm.is_correct && !twoMarkState.bowl_solved.includes(tm.question_id)) {
        twoMarkState.bowl_solved.push(tm.question_id);
      }
    }
  }

  if (payload.five_mark_action && typeof payload.five_mark_action === "object") {
    const fm = payload.five_mark_action as {
      question_id: string;
      step: "studied" | "match" | "choose" | "arrange";
      is_correct: boolean;
    };
    if (fm.step === "studied") {
      if (!fiveMarkState.studied_ids.includes(fm.question_id)) {
        fiveMarkState.studied_ids.push(fm.question_id);
      }
    } else {
      const attemptKey = `${fm.question_id}:${fm.step}`;
      const prior = Number(fiveMarkState.attempts[attemptKey] || 0);
      fiveMarkState.attempts[attemptKey] = prior + 1;
      delta += awardOptimisticPoints(pointsAwarded, `5m:${attemptKey}`, fm.is_correct, prior);
      if (fm.is_correct) {
        const list =
          fm.step === "match"
            ? fiveMarkState.match_done
            : fm.step === "choose"
              ? fiveMarkState.choose_done
              : fiveMarkState.arrange_done;
        if (!list.includes(fm.question_id)) {
          list.push(fm.question_id);
        }
      }
    }
  }

  if (typeof payload.timeline_explored_id === "string") {
    if (!rememberState.timeline_explored.includes(payload.timeline_explored_id)) {
      rememberState.timeline_explored.push(payload.timeline_explored_id);
    }
  }

  if (payload.timeline_match_done !== undefined) {
    const prior = Number(rememberState.timeline_attempts.match || 0);
    rememberState.timeline_attempts.match = prior + 1;
    const ok = Boolean(
      payload.timeline_match_correct !== undefined
        ? payload.timeline_match_correct
        : payload.timeline_match_done,
    );
    delta += awardOptimisticPoints(pointsAwarded, "tl:match", ok, prior);
    if (payload.timeline_match_done && ok) {
      rememberState.timeline_match_done = true;
    }
  }

  if (payload.timeline_order_done !== undefined) {
    const prior = Number(rememberState.timeline_attempts.order || 0);
    rememberState.timeline_attempts.order = prior + 1;
    const ok = Boolean(
      payload.timeline_order_correct !== undefined
        ? payload.timeline_order_correct
        : payload.timeline_order_done,
    );
    delta += awardOptimisticPoints(pointsAwarded, "tl:order", ok, prior);
    if (payload.timeline_order_done && ok) {
      rememberState.timeline_order_done = true;
    }
  }

  if (payload.map_check && typeof payload.map_check === "object") {
    const mc = payload.map_check as { location_id: string; tapped_id: string };
    const prior = Number(mapState.attempts[mc.location_id] || 0);
    mapState.attempts[mc.location_id] = prior + 1;
    const ok = mc.tapped_id === mc.location_id;
    delta += awardOptimisticPoints(pointsAwarded, `lmap:${mc.location_id}`, ok, prior);
    if (!mapState.checked_ids.includes(mc.location_id)) {
      mapState.checked_ids.push(mc.location_id);
    }
    if (ok && !mapState.correct_ids.includes(mc.location_id)) {
      mapState.correct_ids.push(mc.location_id);
    }
    const locs = lesson.map?.locations || [];
    if (locs.length > 0 && locs.every((l) => mapState.checked_ids.includes(l.id))) {
      mapState.completed = true;
    }
  }

  const totalSections = lesson.sections.length;
  const learnPct =
    totalSections > 0
      ? Math.min(100, Math.round((completedSections.length / totalSections) * 100))
      : 100;

  const totalPractice =
    lesson.mcq.length + lesson.fill.length + lesson.statements.length + lesson.match.length;
  const answeredPractice = Object.keys(practiceState.answers).length;
  const practicePct =
    totalPractice > 0
      ? Math.min(100, Math.round((answeredPractice / totalPractice) * 100))
      : 100;

  const twoMarkQs = lesson.written.filter((w) => w.marks === 2);
  const fiveMarkQs = lesson.written.filter((w) => w.marks === 5);
  const doneTwoMark = twoMarkQs.filter((q, i) =>
    twoMarkState.bowl_solved.includes(q.id || `2m-${i}`),
  ).length;
  const doneFiveMark = fiveMarkQs.filter((q, i) => {
    const id = q.id || `5m-${i}`;
    return (
      fiveMarkState.match_done.includes(id) &&
      fiveMarkState.choose_done.includes(id) &&
      fiveMarkState.arrange_done.includes(id)
    );
  }).length;
  const totalWritten = lesson.written.length;
  const writePct =
    totalWritten > 0
      ? Math.min(100, Math.round(((doneTwoMark + doneFiveMark) / totalWritten) * 100))
      : 100;

  const weights: [number, number, boolean][] = [
    [0.4, learnPct, totalSections > 0],
    [0.2, prev.remember_pct, lesson.words.length > 0],
    [0.2, practicePct, totalPractice > 0],
    [0.2, writePct, totalWritten > 0],
  ];
  const activeWeights = weights.filter(([, , exists]) => exists);
  const wSum = activeWeights.reduce((acc, [w]) => acc + w, 0);
  const totalPct =
    wSum > 0
      ? Math.round(activeWeights.reduce((acc, [w, val]) => acc + (w / wSum) * val, 0))
      : 0;

  const learnStar = totalSections > 0 ? completedSections.length >= totalSections : true;
  const questionsStar =
    (totalPractice > 0 ? answeredPractice >= totalPractice : true) &&
    (totalWritten > 0 ? doneTwoMark + doneFiveMark >= totalWritten : true);
  const timelineDone =
    lesson.timeline.length > 0
      ? rememberState.timeline_match_done && rememberState.timeline_order_done
      : true;
  const mapDone = (lesson.map?.locations?.length || 0) > 0 ? mapState.completed : true;
  const timelineMapStar = timelineDone && mapDone;
  const stars = Number(learnStar) + Number(questionsStar) + Number(timelineMapStar);

  return {
    ...prev,
    learn_pct: learnPct,
    practice_pct: practicePct,
    write_pct: writePct,
    total_pct: totalPct,
    stars,
    star_details: {
      learn: learnStar,
      questions: questionsStar,
      timeline_map: timelineMapStar,
    },
    completed_sections: completedSections,
    one_mark_studied: oneMarkStudied,
    practice_state: practiceState,
    two_mark_state: twoMarkState,
    five_mark_state: fiveMarkState,
    remember_state: rememberState,
    map_state: mapState,
    points_awarded: pointsAwarded,
    points_delta: delta,
    user_points: prev.user_points + delta,
  };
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

  const lessonRef = React.useRef<LessonDetail | null>(null);
  const progressRef = React.useRef<LessonProgressState | null>(null);
  const queueRef = React.useRef<QueuedSave[]>([]);
  const flushingRef = React.useRef(false);
  const sessionTokenRef = React.useRef(0);

  React.useEffect(() => {
    let active = true;
    const token = ++sessionTokenRef.current;
    setLoading(true);
    setError(null);
    lessonRef.current = null;
    progressRef.current = null;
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
        lessonRef.current = data;
        progressRef.current = data.progress;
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
          queueRef.current.shift();
          setPendingCount(queueRef.current.length);
          if (!head.animated && (res.points_delta ?? 0) > 0) {
            awardPointsAnimation(res.points_delta, head.triggerEl);
          }
          // Only reconcile full progress state once all newer optimistic writes have drained
          if (queueRef.current.length === 0) {
            progressRef.current = res;
            setProgress(res);
            setPointsDirect(res.user_points);
          }
        } catch {
          if (sessionTokenRef.current !== token) return;
          setPendingCount(queueRef.current.length);
          setSaveStatus("error");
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
  ): { points_delta: number } {
    let optimisticDelta = 0;
    if (lessonRef.current && progressRef.current) {
      const next = applyOptimisticProgress(lessonRef.current, progressRef.current, payload);
      optimisticDelta = next.points_delta;
      progressRef.current = next;
      setProgress(next);
      setPointsDirect(next.user_points);
      if (optimisticDelta > 0) {
        awardPointsAnimation(optimisticDelta, triggerEl);
      }
    }

    queueRef.current.push({
      payload,
      triggerEl,
      animated: optimisticDelta > 0,
    });
    setPendingCount(queueRef.current.length);
    void flushQueue();
    return { points_delta: optimisticDelta };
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
          onCompleteSection={(secId, idx) => {
            sendProgress({ completed_section_id: secId, completed_section_index: idx });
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
          onMarkStudied={() => {
            sendProgress({ one_mark_studied: true });
          }}
          onAnswer={(payload, el) => sendProgress({ practice_answer: payload }, el)}
          onNextStage={() => setTab("two_mark")}
        />
      )}

      {tab === "two_mark" && (
        <TwoMarkPanel
          questions={twoMarkQs}
          twoMarkState={progress.two_mark_state}
          onAction={(payload, el) => sendProgress({ two_mark_action: payload }, el)}
          onNextStage={() => setTab("five_mark")}
        />
      )}

      {tab === "five_mark" && (
        <FiveMarkPanel
          questions={fiveMarkQs}
          fiveMarkState={progress.five_mark_state}
          onStep={(payload, el) => sendProgress({ five_mark_action: payload }, el)}
          onNextStage={() => setTab("timeline")}
        />
      )}

      {tab === "timeline" && (
        <TimelinePanel
          timeline={lesson.timeline}
          rememberState={progress.remember_state}
          onExplore={(id) => {
            sendProgress({ timeline_explored_id: id });
          }}
          onMatchDone={(ok, el) =>
            sendProgress({ timeline_match_done: ok, timeline_match_correct: ok }, el)
          }
          onOrderDone={(ok, el) =>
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
            onLearnPin={(place: MapPlace) => {
              setWorldMap((prev) => {
                if (!prev) return prev;
                if (prev.progress.learned_ids.includes(place.id)) return prev;
                return {
                  ...prev,
                  progress: {
                    ...prev.progress,
                    learned_ids: [...prev.progress.learned_ids, place.id],
                  },
                };
              });
              void checkMapPlace("world", {
                action: "learn",
                place_id: place.id,
              })
                .then((res) => {
                  setWorldMap((prev) => (prev ? { ...prev, progress: res.progress } : prev));
                })
                .catch(() => {});
            }}
            onTestPin={(place: MapPlace, tapped: MapPlace, el) => {
              const lessonLoc = locByName.get(place.name.toLowerCase());
              const tappedLoc = locByName.get(tapped.name.toLowerCase());
              const ok = place.id === tapped.id;
              const res = lessonLoc
                ? sendProgress(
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

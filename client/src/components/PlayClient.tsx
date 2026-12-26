"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ChapterContent, ChapterEvent, ChapterPlace } from "@/lib/content";
import {
  getChapterProgress,
  loadProgress,
  markMatchesCompleted,
  markTimelineCompleted,
  recordMapAttempt,
  recordMcqAnswer,
} from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";
import { ProgressBar } from "@/components/ProgressBar";
import { ActivityCompleteCard } from "@/components/ActivityCompleteCard";

interface PlayClientProps {
  chapter: ChapterContent;
}

function deterministicShuffleEvents(events: ChapterEvent[]): ChapterEvent[] {
  const slice = events.slice(0, 5);
  return [...slice].sort((a, b) => (a.id > b.id ? -1 : 1));
}

export function PlayClient({ chapter }: PlayClientProps) {
  const allMcqs = useMemo(
    () => chapter.questions.filter((q) => q.type === "mcq"),
    [chapter.questions]
  );
  const allFills = useMemo(
    () => chapter.questions.filter((q) => q.type === "fill"),
    [chapter.questions]
  );
  const allTf = useMemo(
    () => chapter.questions.filter((q) => q.type === "tf"),
    [chapter.questions]
  );
  const [mode, setMode] = useState<"mcq" | "tf" | "fill" | "match" | "timeline" | "map">("mcq");
  const [reviewOnly, setReviewOnly] = useState(false);

  // True/False state
  const [tfIdx, setTfIdx] = useState(0);
  const [tfSelected, setTfSelected] = useState<string | null>(null);
  const [tfHint, setTfHint] = useState(false);

  // Fill-in-the-blanks state
  const [fillIdx, setFillIdx] = useState(0);
  const [fillInput, setFillInput] = useState("");
  const [fillChecked, setFillChecked] = useState<boolean | null>(null);
  const [fillHint, setFillHint] = useState(false);

  // Progress-backed state
  const [correctIds, setCorrectIds] = useState<string[]>([]);
  const [weakIds, setWeakIds] = useState<string[]>([]);

  // MCQ state
  const [qIdx, setQIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);

  // Match state
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matchedLefts, setMatchedLefts] = useState<string[]>([]);
  const [matchFeedback, setMatchFeedback] = useState<string>("");

  // Timeline state
  const [timelineOrder, setTimelineOrder] = useState<ChapterEvent[]>(() =>
    deterministicShuffleEvents(chapter.events)
  );
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [timelineChecked, setTimelineChecked] = useState<boolean | null>(null);

  // Map state
  const mapRef = useRef<HTMLDivElement | null>(null);
  const [placeIdx, setPlaceIdx] = useState(0);
  const [foundPlaces, setFoundPlaces] = useState<string[]>([]);
  const [missedPlaces, setMissedPlaces] = useState<string[]>([]);
  const [placeAttempts, setPlaceAttempts] = useState<Record<string, number>>({});
  const [revealedPlaceId, setRevealedPlaceId] = useState<string | null>(null);
  const [lastTap, setLastTap] = useState<{ x: number; y: number; ok: boolean } | null>(null);
  const [mapMessage, setMapMessage] = useState("");

  const rightItems = useMemo(() => {
    const items = chapter.matches.map((m) => m.right);
    return [...items].sort((a, b) => a.localeCompare(b));
  }, [chapter.matches]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const m = params.get("mode");
      if (m === "map" || m === "timeline" || m === "match" || m === "fill" || m === "tf") {
        setMode(m);
      }
    }
    const state = loadProgress();
    const prog = getChapterProgress(state, chapter.id);
    setCorrectIds(prog.mcqCorrect);
    setWeakIds(prog.weakItems);
    if (prog.matchesCompleted) {
      setMatchedLefts(chapter.matches.map((m) => m.left));
    }
    setFoundPlaces(prog.mapFound);
    setMissedPlaces(prog.mapMistakes);
    setPlaceAttempts(prog.mapAttempts);
  }, [chapter.id, chapter.matches, chapter.places]);

  const activeMcqs = useMemo(() => {
    if (!reviewOnly) return allMcqs;
    const filtered = allMcqs.filter((q) => weakIds.includes(q.id));
    return filtered.length > 0 ? filtered : allMcqs;
  }, [allMcqs, reviewOnly, weakIds]);

  const currentQ = activeMcqs[qIdx % Math.max(activeMcqs.length, 1)];
  const isCorrectSelection = currentQ && selectedOption === currentQ.answer;

  function handleOptionClick(option: string) {
    if (!currentQ) return;
    setSelectedOption(option);
    const ok = option === currentQ.answer;
    const updated = recordMcqAnswer(chapter.id, currentQ.id, ok);
    const prog = getChapterProgress(updated, chapter.id);
    setCorrectIds(prog.mcqCorrect);
    setWeakIds(prog.weakItems);
  }

  function handleNextQuestion() {
    setSelectedOption(null);
    setShowHint(false);
    setQIdx((prev) => (prev + 1 < activeMcqs.length ? prev + 1 : 0));
  }

  function handleMatchRight(rightValue: string) {
    if (!selectedLeft) {
      setMatchFeedback("Pick an item from the left column first.");
      return;
    }
    const pair = chapter.matches.find((m) => m.left === selectedLeft);
    if (pair && pair.right === rightValue) {
      const nextMatched = Array.from(new Set([...matchedLefts, selectedLeft]));
      setMatchedLefts(nextMatched);
      setSelectedLeft(null);
      setMatchFeedback("Correct match!");
      if (nextMatched.length === chapter.matches.length) {
        markMatchesCompleted(chapter.id);
      }
    } else {
      setMatchFeedback("Not a match. Try another pair!");
    }
  }

  function moveTimelineItem(idx: number, direction: -1 | 1) {
    const target = idx + direction;
    if (target < 0 || target >= timelineOrder.length) return;
    const next = [...timelineOrder];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setTimelineOrder(next);
    setTimelineChecked(null);
  }

  function handleCheckTimeline() {
    const isSorted = timelineOrder.every(
      (ev, i) => i === 0 || timelineOrder[i - 1].sortKey <= ev.sortKey
    );
    setTimelineChecked(isSorted);
    if (isSorted) {
      markTimelineCompleted(chapter.id);
    }
  }

  const currentPlace: ChapterPlace | undefined = chapter.places[placeIdx];
  const currentPlaceAttempts = currentPlace ? placeAttempts[currentPlace.id] || 0 : 0;
  const resolvedPlacesCount = new Set([...foundPlaces, ...missedPlaces]).size;
  const isPlaceLocked = currentPlace ? revealedPlaceId === currentPlace.id : false;

  function advanceToNextPlace() {
    setRevealedPlaceId(null);
    setLastTap(null);
    setMapMessage("");
    setPlaceIdx((prev) => (prev + 1 < chapter.places.length ? prev + 1 : 0));
  }

  function handleMapClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!currentPlace || !mapRef.current || isPlaceLocked) return;
    if (resolvedPlacesCount >= chapter.places.length) return;

    const rect = mapRef.current.getBoundingClientRect();
    const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 100);

    const dist = Math.hypot(xPct - currentPlace.x, yPct - currentPlace.y);
    const isHit = dist <= 11;
    setLastTap({ x: xPct, y: yPct, ok: isHit });

    const updated = recordMapAttempt(chapter.id, currentPlace.id, isHit, chapter.places.length);
    const prog = getChapterProgress(updated, chapter.id);
    setFoundPlaces(prog.mapFound);
    setMissedPlaces(prog.mapMistakes);
    setPlaceAttempts(prog.mapAttempts);

    if (isHit) {
      setMapMessage(`Nice work! You found ${currentPlace.name}.`);
      setRevealedPlaceId(currentPlace.id);
      return;
    }

    const attemptsNow = prog.mapAttempts[currentPlace.id] || 1;
    if (attemptsNow === 1) {
      setMapMessage("Not quite. Try again.");
    } else if (attemptsNow === 2) {
      setMapMessage("Look at the region carefully. One more try.");
    } else {
      setRevealedPlaceId(currentPlace.id);
      setMapMessage(`Here is ${currentPlace.name}. Added to your revision list.`);
    }
  }

  const tabs: Array<{ id: typeof mode; label: string }> = [
    { id: "mcq", label: `Choose (${allMcqs.length})` },
    { id: "tf", label: `True/False (${allTf.length})` },
    { id: "fill", label: `Fill (${allFills.length})` },
    { id: "match", label: `Match (${chapter.matches.length})` },
    { id: "timeline", label: "Timeline" },
    { id: "map", label: `Map (${chapter.places.length})` },
  ];

  const activeHintText =
    mode === "mcq" && showHint && currentQ
      ? currentQ.hint
      : mode === "tf" && tfHint && allTf[tfIdx]
      ? allTf[tfIdx].hint
      : mode === "fill" && fillHint && allFills[fillIdx]
      ? allFills[fillIdx].hint
      : null;

  return (
    <main className="space-y-6">
      <PageHeader
        backHref={`/chapter/${chapter.id}`}
        backLabel="Chapter"
        breadcrumbs={[
          { label: "Home", href: "/social-science" },
          { label: "Unit 1", href: `/chapter/${chapter.id}` },
          { label: "Practise" },
        ]}
        title="2. Practise & Play"
        subtitle="MCQs, True/False, Fill in the blanks, Match, Timeline Ordering, and Map Locating."
      />

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#e5e7eb] bg-white p-1.5">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMode(tab.id)}
            className={`min-h-[48px] flex-1 rounded-lg px-3 text-sm font-semibold transition-colors ${
              mode === tab.id ? "bg-[#1d4ed8] text-white" : "text-[#4b5563] hover:text-[#111827]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">

      {mode === "mcq" && currentQ && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5e7eb] bg-white p-5">
            <div className="min-w-[200px] flex-1">
              <ProgressBar value={correctIds.length} max={allMcqs.length} label="Questions solved" />
            </div>
            {weakIds.some((id) => allMcqs.some((q) => q.id === id)) && (
              <button
                type="button"
                onClick={() => {
                  setReviewOnly((prev) => !prev);
                  setQIdx(0);
                  setSelectedOption(null);
                }}
                className={`min-h-[40px] rounded-lg border px-3.5 text-sm font-semibold ${
                  reviewOnly
                    ? "border-[#b45309] bg-[#fffbeb] text-[#92400e]"
                    : "border-[#d1d5db] bg-white text-[#374151]"
                }`}
              >
                {reviewOnly ? "Showing missed only ✓" : "Revise missed only"}
              </button>
            )}
          </div>

          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
            <div className="mb-3 flex items-center justify-between text-sm text-[#4b5563]">
              <span className="font-semibold tabular-nums">
                Question {(qIdx % activeMcqs.length) + 1} of {activeMcqs.length}
              </span>
              <span className="rounded bg-[#f3f4f6] px-2 py-0.5 text-xs font-medium tabular-nums">
                1 mark · p. {currentQ.page}
              </span>
            </div>

            <h2 className="text-xl font-bold leading-snug text-[#111827]">{currentQ.q}</h2>

            <div className="mt-5 space-y-2.5">
              {currentQ.options.map((opt, idx) => {
                const isSelected = selectedOption === opt;
                const isRight = opt === currentQ.answer;
                let style = "border-[#d1d5db] bg-white text-[#111827] hover:border-[#1d4ed8]";
                if (isSelected && isRight) {
                  style = "border-[#15803d] bg-[#f0fdf4] text-[#14532d]";
                } else if (isSelected && !isRight) {
                  style = "border-[#b91c1c] bg-[#fef2f2] text-[#7f1d1d]";
                }

                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleOptionClick(opt)}
                    className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-base font-medium transition-colors ${style}`}
                  >
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-current text-xs font-bold">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>

            {selectedOption && (
              <div
                className={`mt-4 rounded-lg border p-3.5 text-base ${
                  isCorrectSelection
                    ? "animate-pop-in border-[#bbf7d0] bg-[#f0fdf4] text-[#14532d]"
                    : "animate-gentle-nudge border-[#fecaca] bg-[#fef2f2] text-[#7f1d1d]"
                }`}
              >
                <p className="font-semibold">
                  {isCorrectSelection
                    ? "Good thinking! You are improving."
                    : `Almost there. Correct answer: ${currentQ.answer}`}
                </p>
                {currentQ.explanation && <p className="mt-1 text-sm">{currentQ.explanation}</p>}
              </div>
            )}

            {showHint && (
              <div className="mt-3 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5 text-sm text-[#92400e]">
                <span className="font-semibold">Hint: </span>
                {currentQ.hint}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setShowHint((prev) => !prev)}
                className="min-h-[44px] rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151] hover:bg-[#f3f4f6]"
              >
                {showHint ? "Hide hint" : "Show hint"}
              </button>

              <button
                type="button"
                onClick={handleNextQuestion}
                className="min-h-[48px] rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
              >
                {qIdx + 1 < activeMcqs.length ? "Next question →" : "Restart quiz"}
              </button>
            </div>
          </div>
        </section>
      )}

      {mode === "tf" && allTf[tfIdx] && (
        <section className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
          <div className="mb-3 flex items-center justify-between text-sm text-[#4b5563]">
            <span className="font-semibold tabular-nums">
              True or False {tfIdx + 1} of {allTf.length}
            </span>
            <span className="rounded bg-[#f3f4f6] px-2 py-0.5 text-xs font-medium tabular-nums">
              1 mark · p. {allTf[tfIdx].page}
            </span>
          </div>

          <h2 className="text-xl font-bold leading-snug text-[#111827]">{allTf[tfIdx].q}</h2>

          <div className="mt-5 grid grid-cols-2 gap-3">
            {["True", "False"].map((opt) => {
              const isSelected = tfSelected === opt;
              const isRight = opt === allTf[tfIdx].answer;
              let style = "border-[#d1d5db] bg-white text-[#111827] hover:border-[#1d4ed8]";
              if (isSelected && isRight) style = "border-[#15803d] bg-[#f0fdf4] text-[#14532d]";
              if (isSelected && !isRight) style = "border-[#b91c1c] bg-[#fef2f2] text-[#7f1d1d]";
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setTfSelected(opt);
                    const updated = recordMcqAnswer(
                      chapter.id,
                      allTf[tfIdx].id,
                      opt === allTf[tfIdx].answer,
                      "tf"
                    );
                    setCorrectIds(getChapterProgress(updated, chapter.id).mcqCorrect);
                  }}
                  className={`min-h-[52px] rounded-xl border px-4 text-base font-semibold transition-colors ${style}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {tfSelected && (
            <div
              className={`mt-4 rounded-lg border p-3.5 text-base ${
                tfSelected === allTf[tfIdx].answer
                  ? "animate-pop-in border-[#bbf7d0] bg-[#f0fdf4] text-[#14532d]"
                  : "animate-gentle-nudge border-[#fecaca] bg-[#fef2f2] text-[#7f1d1d]"
              }`}
            >
              <p className="font-semibold">
                {tfSelected === allTf[tfIdx].answer
                  ? "Good thinking! You are improving."
                  : `Almost there. Correct answer: ${allTf[tfIdx].answer}`}
              </p>
              {allTf[tfIdx].explanation && (
                <p className="mt-1 text-sm">{allTf[tfIdx].explanation}</p>
              )}
            </div>
          )}

          {tfHint && (
            <div className="mt-3 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5 text-sm text-[#92400e]">
              <span className="font-semibold">Hint: </span>
              {allTf[tfIdx].hint}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setTfHint((prev) => !prev)}
              className="min-h-[44px] rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151]"
            >
              {tfHint ? "Hide hint" : "Show hint"}
            </button>
            <button
              type="button"
              onClick={() => {
                setTfSelected(null);
                setTfHint(false);
                setTfIdx((prev) => (prev + 1 < allTf.length ? prev + 1 : 0));
              }}
              className="min-h-[48px] rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
            >
              {tfIdx + 1 < allTf.length ? "Next →" : "Restart"}
            </button>
          </div>
        </section>
      )}

      {mode === "fill" && allFills[fillIdx] && (
        <section className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
          <div className="mb-3 flex items-center justify-between text-sm text-[#4b5563]">
            <span className="font-semibold tabular-nums">
              Fill in the blank {fillIdx + 1} of {allFills.length}
            </span>
            <span className="rounded bg-[#f3f4f6] px-2 py-0.5 text-xs font-medium tabular-nums">
              1 mark · p. {allFills[fillIdx].page}
            </span>
          </div>

          <h2 className="text-xl font-bold leading-snug text-[#111827]">{allFills[fillIdx].q}</h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const current = allFills[fillIdx];
              const ok = fillInput.trim().toLowerCase() === current.answer.trim().toLowerCase();
              setFillChecked(ok);
              const updated = recordMcqAnswer(chapter.id, current.id, ok);
              setCorrectIds(getChapterProgress(updated, chapter.id).mcqCorrect);
            }}
            className="mt-4 flex flex-wrap gap-2.5"
          >
            <input
              type="text"
              value={fillInput}
              onChange={(e) => {
                setFillInput(e.target.value);
                setFillChecked(null);
              }}
              placeholder="Type your answer"
              className="min-h-[48px] flex-1 rounded-lg border border-[#d1d5db] bg-white px-3.5 text-base text-[#111827] focus:border-[#1d4ed8] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[48px] rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
            >
              Check
            </button>
          </form>

          {fillChecked !== null && (
            <div
              className={`mt-4 rounded-lg border p-3.5 text-base ${
                fillChecked
                  ? "animate-pop-in border-[#bbf7d0] bg-[#f0fdf4] text-[#14532d]"
                  : "animate-gentle-nudge border-[#fecaca] bg-[#fef2f2] text-[#7f1d1d]"
              }`}
            >
              <p className="font-semibold">
                {fillChecked
                  ? `Good thinking! The answer is ${allFills[fillIdx].answer}.`
                  : `Almost there. Correct answer: ${allFills[fillIdx].answer}`}
              </p>
              {allFills[fillIdx].explanation && (
                <p className="mt-1 text-sm">{allFills[fillIdx].explanation}</p>
              )}
            </div>
          )}

          {fillHint && (
            <div className="mt-3 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3.5 text-sm text-[#92400e]">
              <span className="font-semibold">Hint: </span>
              {allFills[fillIdx].hint}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setFillHint((prev) => !prev)}
              className="min-h-[44px] rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151]"
            >
              {fillHint ? "Hide hint" : "Show hint"}
            </button>

            <button
              type="button"
              onClick={() => {
                setFillInput("");
                setFillChecked(null);
                setFillHint(false);
                setFillIdx((prev) => (prev + 1 < allFills.length ? prev + 1 : 0));
              }}
              className="min-h-[48px] rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
            >
              {fillIdx + 1 < allFills.length ? "Next →" : "Restart"}
            </button>
          </div>
        </section>
      )}

      {mode === "match" && (
        <section className="space-y-4">
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5">
            <ProgressBar
              value={matchedLefts.length}
              max={chapter.matches.length}
              label="Pairs matched"
            />
          </div>

          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
            <p className="mb-4 text-base text-[#4b5563]">
              Tap one item on the left, then tap its match on the right.
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2.5">
                {chapter.matches.map((pair) => {
                  const isMatched = matchedLefts.includes(pair.left);
                  const isSelected = selectedLeft === pair.left;
                  return (
                    <button
                      key={pair.left}
                      type="button"
                      disabled={isMatched}
                      onClick={() => setSelectedLeft(pair.left)}
                      className={`min-h-[52px] w-full rounded-xl border px-4 py-3 text-left text-base font-semibold transition-colors ${
                        isMatched
                          ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
                          : isSelected
                          ? "border-[#1d4ed8] bg-[#eff6ff] text-[#1e3a8a]"
                          : "border-[#d1d5db] bg-white text-[#111827] hover:border-[#1d4ed8]"
                      }`}
                    >
                      {pair.left} {isMatched ? "✓" : ""}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                {rightItems.map((rightVal) => {
                  const matchedPair = chapter.matches.find(
                    (m) => m.right === rightVal && matchedLefts.includes(m.left)
                  );
                  return (
                    <button
                      key={rightVal}
                      type="button"
                      disabled={Boolean(matchedPair)}
                      onClick={() => handleMatchRight(rightVal)}
                      className={`min-h-[52px] w-full rounded-xl border px-4 py-3 text-left text-base font-medium transition-colors ${
                        matchedPair
                          ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
                          : "border-[#d1d5db] bg-white text-[#111827] hover:border-[#1d4ed8]"
                      }`}
                    >
                      {rightVal} {matchedPair ? "✓" : ""}
                    </button>
                  );
                })}
              </div>
            </div>

            {matchFeedback && (
              <p className="mt-4 text-sm font-medium text-[#374151]">{matchFeedback}</p>
            )}

            {matchedLefts.length === chapter.matches.length && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] p-4">
                <span className="text-base font-semibold text-[#15803d]">
                  All 5 pairs matched! Great job.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMatchedLefts([]);
                    setSelectedLeft(null);
                    setMatchFeedback("");
                  }}
                  className="min-h-[40px] rounded-lg border border-[#86efac] bg-white px-3.5 text-sm font-semibold text-[#15803d]"
                >
                  Play again
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {mode === "timeline" && (
        <section className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
          <h2 className="text-lg font-bold text-[#111827]">Put these events in order</h2>
          <p className="mt-1 text-base text-[#4b5563]">
            Earliest at the top, latest at the bottom. Use the Up / Down buttons or drag rows.
          </p>

          <div className="mt-4 space-y-2.5">
            {timelineOrder.map((ev, idx) => (
              <div
                key={ev.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx === null || dragIdx === idx) return;
                  const next = [...timelineOrder];
                  const [moved] = next.splice(dragIdx, 1);
                  next.splice(idx, 0, moved);
                  setTimelineOrder(next);
                  setDragIdx(null);
                  setTimelineChecked(null);
                }}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#d1d5db] bg-[#f8f7f4] p-3.5"
              >
                <div className="flex items-start gap-3">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white text-xs font-bold tabular-nums text-[#374151]">
                    {idx + 1}
                  </span>
                  <div>
                    <p className="text-base font-medium text-[#111827]">{ev.text}</p>
                    {timelineChecked === true && (
                      <p className="mt-0.5 text-xs font-semibold tabular-nums text-[#15803d]">
                        {ev.date}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Move up: ${ev.text}`}
                    disabled={idx === 0}
                    onClick={() => moveTimelineItem(idx, -1)}
                    className="min-h-[40px] min-w-[40px] rounded-lg border border-[#d1d5db] bg-white text-sm font-bold text-[#111827] disabled:opacity-40"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Move down: ${ev.text}`}
                    disabled={idx === timelineOrder.length - 1}
                    onClick={() => moveTimelineItem(idx, 1)}
                    className="min-h-[40px] min-w-[40px] rounded-lg border border-[#d1d5db] bg-white text-sm font-bold text-[#111827] disabled:opacity-40"
                  >
                    ↓
                  </button>
                </div>
              </div>
            ))}
          </div>

          {timelineChecked !== null && (
            <div
              className={`mt-4 rounded-lg border p-3.5 text-base font-medium ${
                timelineChecked
                  ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
                  : "border-[#fde68a] bg-[#fffbeb] text-[#92400e]"
              }`}
            >
              {timelineChecked
                ? "Perfect! All events are in the right order."
                : "Almost there — check which event happened earliest and try again."}
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleCheckTimeline}
              className="min-h-[48px] rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
            >
              Check order
            </button>
            <button
              type="button"
              onClick={() => {
                setTimelineOrder(deterministicShuffleEvents(chapter.events));
                setTimelineChecked(null);
              }}
              className="min-h-[48px] rounded-lg border border-[#d1d5db] bg-white px-4 text-base font-semibold text-[#374151]"
            >
              Reset
            </button>
          </div>
        </section>
      )}

      {mode === "map" && (
        <section className="space-y-4">
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5">
            <ProgressBar
              value={foundPlaces.length}
              max={chapter.places.length}
              label={`${foundPlaces.length} of ${chapter.places.length} places found`}
            />
          </div>

          <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 sm:p-6">
            {currentPlace && resolvedPlacesCount < chapter.places.length ? (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-lg font-bold text-[#111827]">
                  Locate <span className="text-[#1d4ed8]">{currentPlace.name}</span>
                </p>
                <span className="rounded-lg bg-[#f3f4f6] px-3 py-1 text-sm font-semibold tabular-nums text-[#374151]">
                  Attempts: {currentPlaceAttempts}/3
                </span>
              </div>
            ) : (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] p-3.5">
                <span className="font-semibold text-[#15803d]">
                  Map activity finished! ({foundPlaces.length} of {chapter.places.length} places found)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFoundPlaces([]);
                    setMissedPlaces([]);
                    setPlaceAttempts({});
                    setRevealedPlaceId(null);
                    setPlaceIdx(0);
                    setLastTap(null);
                    setMapMessage("");
                  }}
                  className="min-h-[38px] rounded-lg border border-[#86efac] bg-white px-3 text-sm font-semibold text-[#15803d]"
                >
                  Practice again
                </button>
              </div>
            )}

            <div
              ref={mapRef}
              onClick={handleMapClick}
              role="button"
              tabIndex={0}
              aria-label="Interactive blank world map"
              className={`relative w-full overflow-hidden rounded-xl border border-[#d1d5db] ${
                isPlaceLocked ? "cursor-default" : "cursor-crosshair"
              }`}
            >
              <img
                src="/maps/world.svg"
                alt="Blank practice map of Europe, North Africa, and West Asia"
                className="block h-auto w-full select-none"
                draggable={false}
              />

              {/* Discovered places (green markers) */}
              {chapter.places
                .filter((p) => foundPlaces.includes(p.id))
                .map((p) => (
                  <div
                    key={p.id}
                    style={{ left: `${p.x}%`, top: `${p.y}%` }}
                    className="animate-pop-in pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  >
                    <span className="block h-4 w-4 rounded-full border-2 border-white bg-[#15803d] shadow" />
                    <span className="mt-0.5 block whitespace-nowrap rounded bg-[#14532d]/90 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      {p.name}
                    </span>
                  </div>
                ))}

              {/* Revealed missed places after 3rd wrong attempt (amber marker) */}
              {chapter.places
                .filter((p) => p.id === revealedPlaceId && !foundPlaces.includes(p.id))
                .map((p) => (
                  <div
                    key={p.id}
                    style={{ left: `${p.x}%`, top: `${p.y}%` }}
                    className="animate-pop-in pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  >
                    <span className="block h-4 w-4 rounded-full border-2 border-white bg-[#b45309] shadow" />
                    <span className="mt-0.5 block whitespace-nowrap rounded bg-[#92400e]/95 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      {p.name}
                    </span>
                  </div>
                ))}

              {/* Wrong tap indicator */}
              {lastTap && !lastTap.ok && (
                <div
                  style={{ left: `${lastTap.x}%`, top: `${lastTap.y}%` }}
                  className="animate-gentle-nudge pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#b91c1c]"
                />
              )}
            </div>

            {mapMessage && (
              <div
                className={`mt-4 rounded-xl border p-3.5 text-sm ${
                  lastTap?.ok
                    ? "animate-pop-in border-[#bbf7d0] bg-[#f0fdf4] text-[#14532d]"
                    : isPlaceLocked
                    ? "animate-pop-in border-[#fde68a] bg-[#fffbeb] text-[#92400e]"
                    : "animate-gentle-nudge border-[#fecaca] bg-[#fef2f2] text-[#7f1d1d]"
                }`}
              >
                <p className="font-semibold">{mapMessage}</p>
                {isPlaceLocked && currentPlace?.explanation && (
                  <p className="mt-1">{currentPlace.explanation}</p>
                )}
              </div>
            )}

            {isPlaceLocked && currentPlace && resolvedPlacesCount < chapter.places.length && (
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={advanceToNextPlace}
                  className="min-h-[48px] rounded-xl bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
                >
                  Continue →
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {correctIds.length >= allMcqs.length && (
        <ActivityCompleteCard
          completedTitle="Practice completed!"
          learnedSummary="You answered all 1-mark MCQs. Keep building your memory with flashcards next."
          nextLabel="Continue to Remember"
          nextHref={`/chapter/${chapter.id}/remember`}
          chapterHref={`/chapter/${chapter.id}`}
        />
      )}
        </div>

        {/* Laptop Side Panel for Progress & Hints */}
        <aside aria-label="Practice summary and hints" className="hidden lg:block lg:col-span-4">
          <div className="space-y-4 lg:sticky lg:top-6">
            <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[#4b5563]">
                Practice Progress
              </h2>
              <ProgressBar value={correctIds.length} max={allMcqs.length} label="1-mark MCQs" />
              <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                <div className="rounded-lg bg-[#f8f7f4] p-2.5">
                  <p className="text-[#4b5563]">Pairs matched</p>
                  <p className="mt-0.5 font-bold tabular-nums text-[#111827]">
                    {matchedLefts.length}/{chapter.matches.length}
                  </p>
                </div>
                <div className="rounded-lg bg-[#f8f7f4] p-2.5">
                  <p className="text-[#4b5563]">Map places</p>
                  <p className="mt-0.5 font-bold tabular-nums text-[#111827]">
                    {foundPlaces.length}/{chapter.places.length}
                  </p>
                </div>
              </div>
            </div>

            {activeHintText && (
              <div className="animate-pop-in rounded-xl border border-[#fde68a] bg-[#fffbeb] p-4 text-sm text-[#92400e]">
                <p className="text-xs font-semibold uppercase tracking-wide">Helpful Hint</p>
                <p className="mt-1">{activeHintText}</p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}

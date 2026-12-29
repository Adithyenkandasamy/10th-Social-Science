"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  ArrowDownUp,
  CalendarClock,
  Check,
  CheckCircle2,
  Compass,
  Layers,
  RotateCcw,
  RotateCw,
  Users,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SpeakButton } from "@/components/ui/speak-button";
import {
  lessonImageUrl,
  type LessonPerson,
  type LessonTimelineItem,
  type LessonWord,
  type RememberState,
} from "@/lib/api";
import type { SubjectTheme } from "@/lib/subjects";
import { cn } from "@/lib/utils";

interface RememberTabProps {
  subject: string;
  lessonNumber: number;
  people: LessonPerson[];
  words: LessonWord[];
  timeline: LessonTimelineItem[];
  theme: SubjectTheme;
  initialCompletedFlashcards: string[];
  initialRememberState?: RememberState;
  onFlashcardComplete: (wordId: string) => Promise<void>;
  onTimelineExplore?: (itemId: string) => Promise<void>;
  onTimelineOrderDone?: () => Promise<void>;
}

interface TimelineEntry {
  id: string;
  order: number;
  item: LessonTimelineItem;
}

interface FlashcardEntry {
  id: string;
  item: LessonWord;
}

function buildOrderRound(entries: TimelineEntry[], round: number): TimelineEntry[] {
  // Deduplicate by year/order so chronological ranking is unambiguous.
  const distinct: TimelineEntry[] = [];
  const seenOrders = new Set<number>();
  const seenYears = new Set<string>();
  for (const entry of entries) {
    if (seenOrders.has(entry.order) || seenYears.has(entry.item.year.trim())) {
      continue;
    }
    seenOrders.add(entry.order);
    seenYears.add(entry.item.year.trim());
    distinct.push(entry);
  }
  if (distinct.length <= 5) {
    return distinct;
  }
  const offset = round % distinct.length;
  const picked: TimelineEntry[] = [];
  const step = Math.max(1, Math.floor(distinct.length / 5));
  for (let i = 0; i < 5; i++) {
    const idx = (offset + i * step) % distinct.length;
    if (!picked.some((p) => p.id === distinct[idx].id)) {
      picked.push(distinct[idx]);
    }
  }
  // Fill up to 5 if modulo hit a duplicate
  for (const candidate of distinct) {
    if (picked.length >= 5) break;
    if (!picked.some((p) => p.id === candidate.id)) {
      picked.push(candidate);
    }
  }
  return [...picked].sort((a, b) => a.order - b.order);
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let s = (seed + 1) * 9301 + 49297;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  // Avoid returning already-sorted sequence when more than 1 item exists
  if (copy.length > 1 && copy.every((item, idx) => item === items[idx])) {
    const first = copy.shift();
    if (first !== undefined) copy.push(first);
  }
  return copy;
}

export function RememberTab({
  subject,
  lessonNumber,
  people,
  words,
  timeline,
  theme,
  initialCompletedFlashcards,
  initialRememberState,
  onFlashcardComplete,
  onTimelineExplore,
  onTimelineOrderDone,
}: RememberTabProps) {
  const [subTab, setSubTab] = React.useState<"people" | "flashcards" | "timeline">("people");

  const wordEntries = React.useMemo<FlashcardEntry[]>(
    () =>
      words.map((item, idx) => ({
        id: item.id ?? `word-${idx}`,
        item,
      })),
    [words],
  );

  const [knownWordIds, setKnownWordIds] = React.useState<Set<string>>(() => {
    const initialSet = new Set(initialCompletedFlashcards);
    const resolved = new Set<string>();
    for (const entry of words.map((item, idx) => ({
      id: item.id ?? `word-${idx}`,
      word: item.word,
    }))) {
      if (initialSet.has(entry.id) || initialSet.has(entry.word)) {
        resolved.add(entry.id);
      }
    }
    return resolved;
  });

  const [deck, setDeck] = React.useState<FlashcardEntry[]>(() =>
    wordEntries.filter((entry) => !knownWordIds.has(entry.id)),
  );
  const [flipped, setFlipped] = React.useState(false);

  const timelineEntries = React.useMemo<TimelineEntry[]>(
    () =>
      timeline.map((item, idx) => ({
        id: item.id ?? `tl-${idx}`,
        order: item.order ?? idx + 1,
        item,
      })),
    [timeline],
  );

  const [timelineMode, setTimelineMode] = React.useState<"explore" | "arrange">("explore");
  const [exploredIds, setExploredIds] = React.useState<Set<string>>(
    () => new Set(initialRememberState?.timeline_explored ?? []),
  );
  const [orderDone, setOrderDone] = React.useState<boolean>(
    () => Boolean(initialRememberState?.timeline_order_done),
  );
  const [orderRound, setOrderRound] = React.useState(0);
  const [selectedOrderIds, setSelectedOrderIds] = React.useState<string[]>([]);
  const [orderChecked, setOrderChecked] = React.useState(false);

  const currentCard = deck[0];

  const roundCorrectOrder = React.useMemo(
    () => buildOrderRound(timelineEntries, orderRound),
    [timelineEntries, orderRound],
  );
  const roundPool = React.useMemo(
    () => deterministicShuffle(roundCorrectOrder, orderRound + lessonNumber * 7),
    [roundCorrectOrder, orderRound, lessonNumber],
  );

  async function markKnown() {
    if (!currentCard) return;
    const nextKnown = new Set(knownWordIds);
    nextKnown.add(currentCard.id);
    setKnownWordIds(nextKnown);
    setFlipped(false);
    setDeck((prev) => prev.slice(1));
    await onFlashcardComplete(currentCard.id);
  }

  function showAgainLater() {
    if (!currentCard) return;
    setFlipped(false);
    setDeck((prev) => [...prev.slice(1), prev[0]]);
  }

  function resetDeck() {
    setDeck(wordEntries);
    setFlipped(false);
  }

  async function handleExploreEvent(id: string) {
    if (!exploredIds.has(id)) {
      const next = new Set(exploredIds);
      next.add(id);
      setExploredIds(next);
    }
    if (onTimelineExplore) {
      await onTimelineExplore(id);
    }
  }

  function toggleArrangeItem(id: string) {
    if (orderChecked) return;
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function checkTimelineOrder() {
    if (selectedOrderIds.length !== roundCorrectOrder.length) return;
    setOrderChecked(true);
    const isCorrect = selectedOrderIds.every(
      (id, idx) => id === roundCorrectOrder[idx]?.id,
    );
    if (isCorrect) {
      setOrderDone(true);
      if (onTimelineOrderDone) {
        await onTimelineOrderDone();
      }
    }
  }

  function resetArrangeAttempt() {
    setSelectedOrderIds([]);
    setOrderChecked(false);
  }

  function nextArrangeSet() {
    setOrderRound((prev) => prev + 1);
    setSelectedOrderIds([]);
    setOrderChecked(false);
  }

  const orderIsCorrect =
    orderChecked &&
    selectedOrderIds.length === roundCorrectOrder.length &&
    selectedOrderIds.every((id, idx) => id === roundCorrectOrder[idx]?.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button
          variant={subTab === "people" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("people")}
        >
          <Users className="h-4 w-4" />
          People ({people.length})
        </Button>
        <Button
          variant={subTab === "flashcards" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("flashcards")}
        >
          <Layers className="h-4 w-4" />
          Flashcards ({knownWordIds.size}/{words.length})
        </Button>
        <Button
          variant={subTab === "timeline" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("timeline")}
        >
          <CalendarClock className="h-4 w-4" />
          Timeline ({timeline.length})
          {orderDone && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
        </Button>
      </div>

      {subTab === "people" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {people.map((person, idx) => {
            const personId = person.id ?? `person-${idx}`;
            return (
              <Card key={personId}>
                <CardContent className="flex items-start gap-4 p-5">
                  {person.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={lessonImageUrl(subject, lessonNumber, person.image)}
                      alt={person.name}
                      className="h-20 w-16 shrink-0 rounded-xl border border-border object-cover"
                    />
                  ) : (
                    <div
                      className={cn(
                        "flex h-20 w-16 shrink-0 items-center justify-center rounded-xl border text-lg font-bold",
                        theme.badgeClass,
                      )}
                    >
                      {person.name
                        .split(" ")
                        .slice(0, 2)
                        .map((part) => part[0])
                        .join("")}
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-foreground">{person.name}</h3>
                      <SpeakButton
                        speechId={`person-${personId}`}
                        text={`${person.name}. ${person.role}`}
                        label={person.name}
                        compact
                      />
                    </div>
                    <p className="text-sm leading-relaxed text-muted-foreground">{person.role}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {subTab === "flashcards" && (
        <div className="mx-auto max-w-xl space-y-4">
          {currentCard ? (
            <>
              <motion.div
                key={`${currentCard.id}-${flipped ? "back" : "front"}`}
                initial={{ opacity: 0.6, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.18 }}
              >
                <Card
                  onClick={() => setFlipped((f) => !f)}
                  className="cursor-pointer select-none border-2 hover:border-primary/40"
                >
                  <CardHeader className="flex-row items-center justify-between gap-2">
                    <Badge className={theme.badgeClass}>
                      {flipped ? "Meaning" : "Term"}
                    </Badge>
                    <div className="flex items-center gap-2">
                      <SpeakButton
                        speechId={`fc-${currentCard.id}-${flipped ? "meaning" : "term"}`}
                        text={flipped ? currentCard.item.meaning : currentCard.item.word}
                        label={flipped ? "meaning" : "term"}
                      />
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <RotateCw className="h-3.5 w-3.5" />
                        Tap to flip
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="flex min-h-44 items-center justify-center p-8 text-center">
                    {!flipped ? (
                      <p className="text-2xl font-bold text-foreground">
                        {currentCard.item.word}
                      </p>
                    ) : (
                      <p className="text-lg leading-relaxed text-foreground">
                        {currentCard.item.meaning}
                      </p>
                    )}
                  </CardContent>
                </Card>
              </motion.div>

              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" onClick={showAgainLater} className="min-h-11 flex-1">
                  Show again
                </Button>
                <Button onClick={markKnown} className="min-h-11 flex-1">
                  <Check className="h-4 w-4" />
                  I know it
                </Button>
              </div>
            </>
          ) : (
            <Card>
              <CardContent className="space-y-4 p-8 text-center">
                <CardTitle>All {words.length} flashcards reviewed!</CardTitle>
                <Button variant="outline" onClick={resetDeck}>
                  Review deck again
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {subTab === "timeline" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-3">
            <div className="flex flex-wrap gap-2">
              <Button
                variant={timelineMode === "explore" ? "default" : "outline"}
                size="sm"
                onClick={() => setTimelineMode("explore")}
              >
                <Compass className="h-4 w-4" />
                Explore events ({exploredIds.size}/{timelineEntries.length})
              </Button>
              <Button
                variant={timelineMode === "arrange" ? "default" : "outline"}
                size="sm"
                onClick={() => setTimelineMode("arrange")}
                disabled={roundCorrectOrder.length < 2}
              >
                <ArrowDownUp className="h-4 w-4" />
                Arrange in order
                {orderDone && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
              </Button>
            </div>
            {timelineMode === "explore" && roundCorrectOrder.length >= 2 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setTimelineMode("arrange")}
              >
                Start order game
              </Button>
            )}
          </div>

          {timelineMode === "explore" && (
            <Card>
              <CardContent className="p-5 sm:p-6">
                <p className="mb-4 text-xs text-muted-foreground">
                  Tap an event to mark it studied, or press Listen to hear it.
                </p>
                <ol className="relative space-y-4 pl-6 before:absolute before:bottom-3 before:left-[9px] before:top-3 before:w-0.5 before:bg-border">
                  {timelineEntries.map((entry) => {
                    const isExplored = exploredIds.has(entry.id);
                    return (
                      <li key={entry.id} className="relative">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute -left-6 top-2 h-4 w-4 rounded-full border-4 border-card",
                            isExplored ? "bg-emerald-500" : theme.dotClass,
                          )}
                        />
                        <div
                          onClick={() => handleExploreEvent(entry.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              void handleExploreEvent(entry.id);
                            }
                          }}
                          className={cn(
                            "cursor-pointer rounded-xl border p-3.5 transition-colors",
                            isExplored
                              ? "border-emerald-500/35 bg-emerald-500/5"
                              : "border-border bg-card hover:bg-muted/40",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className={cn("text-sm font-bold tabular-nums", theme.textClass)}>
                                {entry.item.year}
                              </span>
                              {isExplored && (
                                <Badge className="bg-emerald-500/15 text-[10px] text-emerald-700 dark:text-emerald-300">
                                  Studied
                                </Badge>
                              )}
                            </div>
                            <SpeakButton
                              speechId={`tl-${entry.id}`}
                              text={`${entry.item.year}. ${entry.item.event}`}
                              label={`${entry.item.year} event`}
                              compact
                            />
                          </div>
                          <p className="mt-1 text-[15px] leading-relaxed text-foreground">
                            {entry.item.event}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </CardContent>
            </Card>
          )}

          {timelineMode === "arrange" && (
            <Card>
              <CardHeader className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-lg">Tap events from earliest to latest</CardTitle>
                  {orderDone && (
                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      Completed
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  Selected {selectedOrderIds.length} of {roundCorrectOrder.length} events.
                  Tap an event below to add or remove it.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2.5">
                  {roundPool.map((entry) => {
                    const orderIdx = selectedOrderIds.indexOf(entry.id);
                    const isPicked = orderIdx !== -1;
                    const isSlotRight =
                      orderChecked &&
                      isPicked &&
                      roundCorrectOrder[orderIdx]?.id === entry.id;

                    return (
                      <div
                        key={entry.id}
                        role="button"
                        tabIndex={orderChecked ? -1 : 0}
                        aria-disabled={orderChecked}
                        onClick={() => toggleArrangeItem(entry.id)}
                        onKeyDown={(e) => {
                          if (!orderChecked && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            toggleArrangeItem(entry.id);
                          }
                        }}
                        className={cn(
                          "flex min-h-12 w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors",
                          !orderChecked &&
                            (isPicked
                              ? "cursor-pointer border-primary bg-primary/10"
                              : "cursor-pointer border-border bg-card hover:bg-muted/50"),
                          orderChecked &&
                            (isSlotRight
                              ? "border-emerald-500 bg-emerald-500/10"
                              : "border-rose-500 bg-rose-500/10"),
                        )}
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={cn(
                              "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums",
                              isPicked
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border text-muted-foreground",
                            )}
                          >
                            {isPicked ? orderIdx + 1 : "?"}
                          </span>
                          <div className="min-w-0 space-y-1">
                            {orderChecked && (
                              <span className={cn("block text-xs font-bold tabular-nums", theme.textClass)}>
                                {entry.item.year}
                              </span>
                            )}
                            <p className="text-sm leading-relaxed text-foreground">
                              {entry.item.event}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <SpeakButton
                            speechId={`tl-arr-${entry.id}`}
                            text={entry.item.event}
                            label="timeline event"
                            compact
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {orderChecked && (
                  <div
                    className={cn(
                      "rounded-xl border p-4 space-y-2",
                      orderIsCorrect
                        ? "border-emerald-500/40 bg-emerald-500/10"
                        : "border-rose-500/40 bg-rose-500/10",
                    )}
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      {orderIsCorrect ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-300">
                            Correct order! All events are in the right sequence.
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                          <span className="text-rose-700 dark:text-rose-300">
                            Not quite. Check the right order below:
                          </span>
                        </>
                      )}
                    </div>
                    {!orderIsCorrect && (
                      <ol className="space-y-1.5 pl-4 text-sm text-foreground list-decimal">
                        {roundCorrectOrder.map((entry) => (
                          <li key={`ans-${entry.id}`}>
                            <span className="font-semibold tabular-nums">{entry.item.year}:</span>{" "}
                            {entry.item.event}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {!orderChecked ? (
                    <>
                      <Button
                        variant="outline"
                        onClick={resetArrangeAttempt}
                        disabled={selectedOrderIds.length === 0}
                      >
                        <RotateCcw className="h-4 w-4" />
                        Clear
                      </Button>
                      <Button
                        onClick={checkTimelineOrder}
                        disabled={selectedOrderIds.length !== roundCorrectOrder.length}
                      >
                        Check order
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button variant="outline" onClick={resetArrangeAttempt}>
                        <RotateCcw className="h-4 w-4" />
                        Try again
                      </Button>
                      {timelineEntries.length > 5 && (
                        <Button onClick={nextArrangeSet}>Next set</Button>
                      )}
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

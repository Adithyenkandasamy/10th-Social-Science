"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { CalendarClock, Check, Layers, RotateCw, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  lessonImageUrl,
  type LessonPerson,
  type LessonTimelineItem,
  type LessonWord,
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
  onRememberProgress: (pct: number) => Promise<void>;
}

export function RememberTab({
  subject,
  lessonNumber,
  people,
  words,
  timeline,
  theme,
  onRememberProgress,
}: RememberTabProps) {
  const [subTab, setSubTab] = React.useState<"people" | "flashcards" | "timeline">("people");
  const [deck, setDeck] = React.useState<LessonWord[]>(words);
  const [flipped, setFlipped] = React.useState(false);
  const [knownWords, setKnownWords] = React.useState<Set<string>>(() => new Set());

  const currentCard = deck[0];

  async function markKnown() {
    if (!currentCard) return;
    const nextKnown = new Set(knownWords);
    nextKnown.add(currentCard.word);
    setKnownWords(nextKnown);
    setFlipped(false);
    setDeck((prev) => prev.slice(1));
    const pct = Math.min(100, Math.round((nextKnown.size / Math.max(1, words.length)) * 100));
    await onRememberProgress(pct);
  }

  function showAgainLater() {
    if (!currentCard) return;
    setFlipped(false);
    setDeck((prev) => [...prev.slice(1), prev[0]]);
  }

  function resetDeck() {
    setDeck(words);
    setKnownWords(new Set());
    setFlipped(false);
  }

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
          Flashcards ({knownWords.size}/{words.length})
        </Button>
        <Button
          variant={subTab === "timeline" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("timeline")}
        >
          <CalendarClock className="h-4 w-4" />
          Timeline ({timeline.length})
        </Button>
      </div>

      {subTab === "people" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {people.map((person) => (
            <Card key={person.name}>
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
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-foreground">{person.name}</h3>
                    <Badge>p.{person.page}</Badge>
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">{person.role}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {subTab === "flashcards" && (
        <div className="mx-auto max-w-xl space-y-4">
          {currentCard ? (
            <>
              <motion.div
                key={`${currentCard.word}-${flipped ? "back" : "front"}`}
                initial={{ opacity: 0.6, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.18 }}
              >
                <Card
                  onClick={() => setFlipped((f) => !f)}
                  className="cursor-pointer select-none border-2 hover:border-primary/40"
                >
                  <CardHeader className="flex-row items-center justify-between">
                    <Badge className={theme.badgeClass}>
                      {flipped ? "Meaning" : "Term"} · p.{currentCard.page}
                    </Badge>
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <RotateCw className="h-3.5 w-3.5" />
                      Tap to flip
                    </span>
                  </CardHeader>
                  <CardContent className="flex min-h-44 items-center justify-center p-8 text-center">
                    {!flipped ? (
                      <p className="text-2xl font-bold text-foreground">{currentCard.word}</p>
                    ) : (
                      <p className="text-lg leading-relaxed text-foreground">{currentCard.meaning}</p>
                    )}
                  </CardContent>
                </Card>
              </motion.div>

              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" onClick={showAgainLater} className="flex-1">
                  Show again
                </Button>
                <Button onClick={markKnown} className="flex-1">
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
        <Card>
          <CardContent className="p-6">
            <ol className="relative space-y-5 pl-6 before:absolute before:bottom-3 before:left-[9px] before:top-3 before:w-0.5 before:bg-border">
              {timeline.map((item, idx) => (
                <li key={`${item.year}-${idx}`} className="relative">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute -left-6 top-1.5 h-4 w-4 rounded-full border-4 border-card",
                      theme.dotClass,
                    )}
                  />
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className={cn("text-sm font-bold tabular-nums", theme.textClass)}>
                      {item.year}
                    </span>
                    <span className="text-xs text-muted-foreground">p.{item.page}</span>
                  </div>
                  <p className="mt-0.5 text-[15px] leading-relaxed text-foreground">{item.event}</p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import { SpeakButton } from "@/components/ui/speak-button";
import { lessonImageUrl, type LessonSection, type LessonWord } from "@/lib/api";

interface LearnPanelProps {
  subject: string;
  lessonNumber: number;
  sections: LessonSection[];
  words: LessonWord[];
  completedSections: string[];
  accentColor: string;
  onCompleteSection: (sectionId: string, index: number) => Promise<void>;
}

export function LearnPanel({
  subject,
  lessonNumber,
  sections,
  words,
  completedSections,
  accentColor,
  onCompleteSection,
}: LearnPanelProps) {
  const [subMode, setSubMode] = React.useState<"points" | "words">("points");
  const [index, setIndex] = React.useState(0);
  const doneSet = React.useMemo(() => new Set(completedSections), [completedSections]);

  const sec = sections[index];
  const secId = sec ? sec.id || `sec-${index}` : "";
  const isDone = secId ? doneSet.has(secId) : false;

  async function markAndNext() {
    if (!sec) return;
    await onCompleteSection(secId, index);
    if (index < sections.length - 1) {
      setIndex(index + 1);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-2xl border border-[#E2E7F3] bg-white p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubMode("points")}
            className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold ${
              subMode === "points"
                ? "bg-[#4F46E5] text-white"
                : "bg-[#F7F8FC] text-[#1E2A4A] hover:bg-[#EEF0FA]"
            }`}
          >
            Short Points ({completedSections.length}/{sections.length})
          </button>
          <button
            type="button"
            onClick={() => setSubMode("words")}
            className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold ${
              subMode === "words"
                ? "bg-[#4F46E5] text-white"
                : "bg-[#F7F8FC] text-[#1E2A4A] hover:bg-[#EEF0FA]"
            }`}
          >
            Key Words ({words.length})
          </button>
        </div>

        <span className="text-xs font-semibold text-[#5B6785]">
          {completedSections.length} of {sections.length} parts read
        </span>
      </div>

      {subMode === "points" && sec ? (
        <div className="grid grid-cols-12 gap-6">
          {/* Section TOC */}
          <div className="col-span-4 max-h-[560px] space-y-1.5 overflow-y-auto rounded-2xl border border-[#E2E7F3] bg-white p-4">
            <p className="mb-2 px-2 text-xs font-bold uppercase tracking-wider text-[#5B6785]">
              Topics
            </p>
            {sections.map((s, idx) => {
              const sid = s.id || `sec-${idx}`;
              const done = doneSet.has(sid);
              const active = idx === index;
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => setIndex(idx)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                    active
                      ? "bg-[#EEF0FA] font-bold text-[#4F46E5]"
                      : "text-[#475569] hover:bg-[#F7F8FC]"
                  }`}
                >
                  <span className="truncate">
                    {idx + 1}. {s.title}
                  </span>
                  {done && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" />}
                </button>
              );
            })}
          </div>

          {/* Reading Card — NO animations on reading text */}
          <div className="col-span-8 rounded-2xl border border-[#E2E7F3] bg-white p-7 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#E2E7F3] pb-4">
              <div>
                <span
                  className="inline-block rounded-full px-3 py-0.5 text-xs font-bold text-white"
                  style={{ backgroundColor: accentColor }}
                >
                  Part {index + 1} of {sections.length} · Page {sec.page}
                </span>
                <h2 className="mt-2 text-2xl font-bold text-[#1E2A4A]">{sec.title}</h2>
              </div>
              <SpeakButton
                speechId={`learn-sec-${secId}`}
                text={`${sec.title}. ${sec.bullets.join(" ")}`}
                label="Listen"
              />
            </div>

            {sec.image && (
              <div className="overflow-hidden rounded-xl border border-[#E2E7F3] bg-[#F7F8FC] p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lessonImageUrl(subject, lessonNumber, sec.image)}
                  alt={sec.title}
                  className="mx-auto max-h-64 rounded-lg object-contain"
                />
              </div>
            )}

            <ul className="space-y-3">
              {sec.bullets.map((bullet, bIdx) => (
                <li
                  key={bIdx}
                  className="flex items-start justify-between gap-3 rounded-xl bg-[#F7F8FC] px-4 py-3 text-[15px] leading-relaxed text-[#1E2A4A]"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="mt-2 h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: accentColor }}
                    />
                    <span>{bullet}</span>
                  </div>
                  <SpeakButton
                    speechId={`learn-b-${secId}-${bIdx}`}
                    text={bullet}
                    label={`point ${bIdx + 1}`}
                    compact
                  />
                </li>
              ))}
            </ul>

            {sec.note && (
              <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#78350F]">
                {sec.note}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[#E2E7F3] pt-4">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E7F3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1E2A4A] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>

              <button
                type="button"
                onClick={markAndNext}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white ${
                  isDone ? "bg-[#16A34A]" : "bg-[#4F46E5] hover:bg-[#4338CA]"
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {index < sections.length - 1
                    ? isDone
                      ? "Read Again & Next"
                      : "Mark Read & Next"
                    : "Mark Read & Finish"}
                </span>
                {index < sections.length - 1 && <ChevronRight className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {words.map((w, idx) => (
            <div
              key={w.id || idx}
              className="flex items-start justify-between gap-3 rounded-2xl border border-[#E2E7F3] bg-white p-5"
            >
              <div>
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-[#4F46E5]" />
                  <h3 className="text-base font-bold text-[#1E2A4A]">{w.word}</h3>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">{w.meaning}</p>
              </div>
              <SpeakButton
                speechId={`word-${w.id || idx}`}
                text={`${w.word}. ${w.meaning}`}
                label={w.word}
                compact
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

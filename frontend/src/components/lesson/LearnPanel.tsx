"use client";

import * as React from "react";
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, X } from "lucide-react";
import { SpeakButton } from "@/components/ui/speak-button";
import { lessonImageUrl, type LessonSection, type LessonWord } from "@/lib/api";

interface LearnPanelProps {
  subject: string;
  lessonNumber: number;
  sections: LessonSection[];
  words: LessonWord[];
  completedSections: string[];
  accentColor: string;
  onCompleteSection: (sectionId: string, index: number) => void | Promise<void>;
  onNextStage?: () => void;
}

export function LearnPanel({
  subject,
  lessonNumber,
  sections,
  words,
  completedSections,
  accentColor,
  onCompleteSection,
  onNextStage,
}: LearnPanelProps) {
  const [wordsOpen, setWordsOpen] = React.useState(false);
  const [index, setIndex] = React.useState(0);
  const doneSet = React.useMemo(() => new Set(completedSections), [completedSections]);

  React.useEffect(() => {
    if (!wordsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setWordsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [wordsOpen]);

  const sec = sections[index];
  const secId = sec ? sec.id || `sec-${index}` : "";
  const isDone = secId ? doneSet.has(secId) : false;
  const isLast = index >= sections.length - 1;

  function markAndNext() {
    if (!sec) return;
    void onCompleteSection(secId, index);
    if (!isLast) {
      setIndex(index + 1);
    } else if (onNextStage) {
      onNextStage();
    }
  }

  return (
    <>
      {sec && (
        <div className="grid grid-cols-12 gap-6">
          {/* Section TOC */}
          <div className="col-span-4 max-h-[580px] space-y-1.5 overflow-y-auto rounded-2xl border border-[#E2E7F3] bg-white p-4">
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

              <div className="flex shrink-0 items-center gap-2">
                {words.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setWordsOpen(true)}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E7F3] bg-[#F7F8FC] px-3 text-xs font-semibold text-[#1E2A4A] hover:bg-[#EEF0FA]"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-[#4F46E5]" />
                    <span>Key Words ({words.length})</span>
                  </button>
                )}
                <SpeakButton
                  speechId={`learn-sec-${secId}`}
                  text={`${sec.title}. ${sec.bullets.join(" ")}`}
                  label="Listen"
                />
              </div>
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
                  isDone && !isLast ? "bg-[#16A34A]" : "bg-[#4F46E5] hover:bg-[#4338CA]"
                }`}
              >
                {!isLast ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{isDone ? "Read Again & Next" : "Mark Read & Next"}</span>
                    <ChevronRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    <span>Continue to 1 Mark</span>
                    <ChevronRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Key Words Modal */}
      {wordsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E2A4A]/35 p-6 backdrop-blur-[1px]"
          onClick={() => setWordsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Key Words"
        >
          <div
            className="max-h-[80vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-[#E2E7F3] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E7F3] px-6 py-4">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-[#4F46E5]" />
                <h3 className="text-lg font-bold text-[#1E2A4A]">
                  Key Words ({words.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setWordsOpen(false)}
                aria-label="Close Key Words"
                className="cursor-pointer rounded-lg p-1.5 text-[#5B6785] hover:bg-[#F7F8FC] hover:text-[#1E2A4A]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid max-h-[64vh] grid-cols-2 gap-3.5 overflow-y-auto p-6">
              {words.map((w, idx) => (
                <div
                  key={w.id || idx}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#E2E7F3] bg-[#F7F8FC] p-4"
                >
                  <div>
                    <h4 className="text-sm font-bold text-[#1E2A4A]">{w.word}</h4>
                    <p className="mt-1 text-sm leading-relaxed text-[#475569]">{w.meaning}</p>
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
          </div>
        </div>
      )}
    </>
  );
}

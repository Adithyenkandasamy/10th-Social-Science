"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ChapterContent, ChapterWord } from "@/lib/content";
import { getChapterProgress, loadProgress, markNoteRead } from "@/lib/progress";
import { PageHeader } from "@/components/PageHeader";
import { ProgressBar } from "@/components/ProgressBar";
import { ActivityCompleteCard } from "@/components/ActivityCompleteCard";

interface LearnClientProps {
  chapter: ChapterContent;
}

function renderTextWithWords(
  text: string,
  words: ChapterWord[],
  onSelectWord: (word: ChapterWord) => void
) {
  if (words.length === 0) {
    return text;
  }
  const escaped = words.map((w) => w.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    const matched = words.find((w) => w.word.toLowerCase() === part.toLowerCase());
    if (!matched) {
      return <span key={idx}>{part}</span>;
    }
    return (
      <button
        key={idx}
        type="button"
        onClick={() => onSelectWord(matched)}
        className="mx-0.5 inline rounded bg-[#eff6ff] px-1.5 py-0.5 font-semibold text-[#1d4ed8] underline decoration-[#93c5fd] underline-offset-4 hover:bg-[#dbeafe]"
      >
        {part}
      </button>
    );
  });
}

export function LearnClient({ chapter }: LearnClientProps) {
  const [notesRead, setNotesRead] = useState<string[]>([]);
  const [activeWord, setActiveWord] = useState<ChapterWord | null>(null);

  useEffect(() => {
    const state = loadProgress();
    setNotesRead(getChapterProgress(state, chapter.id).notesRead);
  }, [chapter.id]);

  function handleMarkRead(noteId: string) {
    const updated = markNoteRead(chapter.id, noteId);
    setNotesRead(getChapterProgress(updated, chapter.id).notesRead);
  }

  return (
    <main className="space-y-6">
      <PageHeader
        backHref={`/chapter/${chapter.id}`}
        backLabel="Chapter"
        breadcrumbs={[
          { label: "Home", href: "/social-science" },
          { label: "Unit 1", href: `/chapter/${chapter.id}` },
          { label: "Understand" },
        ]}
        title="1. Understand: Simple Notes"
        subtitle="Read one point at a time. Tap any blue word to see its meaning."
      />

      <section className="rounded-xl border border-[#e5e7eb] bg-white p-5">
        <ProgressBar value={notesRead.length} max={chapter.notes.length} label="Notes read" />
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Notes Column */}
        <div className="space-y-4 lg:col-span-8">
          <section aria-label="Chapter notes" className="space-y-4">
            {chapter.notes.map((note, idx) => {
              const isRead = notesRead.includes(note.id);
              return (
                <article
                  key={note.id}
                  className={`rounded-xl border p-5 transition-colors ${
                    isRead ? "border-[#bbf7d0] bg-[#f0fdf4]/40" : "border-[#e5e7eb] bg-white"
                  }`}
                >
                  <div className="mb-2.5 flex items-center justify-between text-sm text-[#4b5563]">
                    <span className="font-semibold tabular-nums">Point {idx + 1}</span>
                    <span className="rounded bg-[#f3f4f6] px-2 py-0.5 text-xs font-medium tabular-nums text-[#374151]">
                      Textbook p. {note.page}
                    </span>
                  </div>

                  <p className="text-[17px] leading-relaxed text-[#111827]">
                    {renderTextWithWords(note.text, chapter.words, (word) => setActiveWord(word))}
                  </p>

                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleMarkRead(note.id)}
                      className={`min-h-[48px] rounded-lg px-4 text-sm font-semibold transition-colors ${
                        isRead
                          ? "border border-[#86efac] bg-white text-[#15803d]"
                          : "bg-[#1d4ed8] text-white hover:bg-[#1e40af]"
                      }`}
                    >
                      {isRead ? "Read ✓" : "Mark as read"}
                    </button>
                  </div>
                </article>
              );
            })}
          </section>

          {notesRead.length >= chapter.notes.length ? (
            <ActivityCompleteCard
              completedTitle="Notes completed!"
              learnedSummary={`You read all ${chapter.notes.length} key points for ${chapter.title}.`}
              nextLabel="Continue to Practise"
              nextHref={`/chapter/${chapter.id}/play`}
              chapterHref={`/chapter/${chapter.id}`}
            />
          ) : (
            <div className="flex flex-wrap justify-between gap-3">
              <Link
                href={`/chapter/${chapter.id}`}
                className="inline-flex min-h-[48px] items-center rounded-lg border border-[#d1d5db] bg-white px-4 text-sm font-semibold text-[#374151]"
              >
                Back to chapter
              </Link>
              <Link
                href={`/chapter/${chapter.id}/play`}
                className="inline-flex min-h-[48px] items-center rounded-lg bg-[#1d4ed8] px-5 text-base font-semibold text-white hover:bg-[#1e40af]"
              >
                Next: Practise →
              </Link>
            </div>
          )}
        </div>

        {/* Laptop Side Panel for Word Meanings & Glossary */}
        <aside aria-label="Word meanings" className="lg:col-span-4">
          <div className="space-y-4 lg:sticky lg:top-6">
            {activeWord && (
              <div className="hidden animate-pop-in rounded-xl border border-[#bfdbfe] bg-[#eff6ff] p-4 lg:block">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#1d4ed8]">
                    Selected word
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveWord(null)}
                    className="text-xs font-semibold text-[#1d4ed8] hover:underline"
                  >
                    Clear
                  </button>
                </div>
                <p className="mt-1 text-lg font-bold capitalize text-[#1e3a8a]">
                  {activeWord.word}
                </p>
                <p className="mt-1 text-base text-[#1e40af]">{activeWord.meaning}</p>
              </div>
            )}

            <div className="rounded-xl border border-[#e5e7eb] bg-white p-5">
              <h2 className="text-base font-bold text-[#111827]">Key Words (Glossary)</h2>
              <p className="mt-1 text-xs text-[#4b5563]">
                Tap any word below or in the notes to highlight its meaning.
              </p>
              <dl className="mt-3 divide-y divide-[#e5e7eb]">
                {chapter.words.map((item) => (
                  <div key={item.word} className="py-2.5">
                    <dt className="text-sm font-semibold capitalize text-[#111827]">
                      {item.word}
                    </dt>
                    <dd className="mt-0.5 text-sm text-[#4b5563]">{item.meaning}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile Bottom Sheet for Word Meanings (< lg) */}
      {activeWord && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-black/35 lg:hidden"
          onClick={() => setActiveWord(null)}
        >
          <div
            role="dialog"
            aria-label={`Meaning of ${activeWord.word}`}
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up w-full rounded-t-2xl border-t border-[#e5e7eb] bg-white p-5 pb-8"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#1d4ed8]">
                  Word Meaning
                </p>
                <h3 className="mt-1 text-xl font-bold capitalize text-[#111827]">
                  {activeWord.word}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveWord(null)}
                className="min-h-[44px] rounded-lg border border-[#d1d5db] px-4 text-sm font-semibold text-[#111827]"
              >
                Close
              </button>
            </div>
            <p className="mt-3 text-base leading-relaxed text-[#374151]">{activeWord.meaning}</p>
          </div>
        </div>
      )}
    </main>
  );
}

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
  const [activeWordByNote, setActiveWordByNote] = useState<Record<string, ChapterWord | null>>({});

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
          { label: "Home", href: "/" },
          { label: "Unit 1", href: `/chapter/${chapter.id}` },
          { label: "Learn" },
        ]}
        title="Learn: Simple Notes"
        subtitle="Read each short point. Tap any blue word to see its meaning."
      />

      <section className="rounded-xl border border-[#e5e7eb] bg-white p-5">
        <ProgressBar value={notesRead.length} max={chapter.notes.length} label="Notes read" />
      </section>

      <section aria-label="Chapter notes" className="space-y-4">
        {chapter.notes.map((note, idx) => {
          const isRead = notesRead.includes(note.id);
          const selectedWord = activeWordByNote[note.id] || null;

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
                {renderTextWithWords(note.text, chapter.words, (word) =>
                  setActiveWordByNote((prev) => ({
                    ...prev,
                    [note.id]: prev[note.id]?.word === word.word ? null : word,
                  }))
                )}
              </p>

              {selectedWord && (
                <div className="mt-3 rounded-lg border border-[#bfdbfe] bg-[#eff6ff] p-3.5 text-base">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#1e3a8a]">{selectedWord.word}: </span>
                      <span className="text-[#1e40af]">{selectedWord.meaning}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveWordByNote((prev) => ({ ...prev, [note.id]: null }))
                      }
                      className="text-sm font-medium text-[#1d4ed8] hover:underline"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleMarkRead(note.id)}
                  className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors ${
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

      <section aria-label="Glossary" className="rounded-xl border border-[#e5e7eb] bg-white p-5">
        <h2 className="text-lg font-bold text-[#111827]">Key Words (Glossary)</h2>
        <p className="mt-1 text-sm text-[#4b5563]">Quick meanings from the textbook.</p>
        <dl className="mt-4 divide-y divide-[#e5e7eb]">
          {chapter.words.map((item) => (
            <div key={item.word} className="py-3 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="font-semibold capitalize text-[#111827]">{item.word}</dt>
              <dd className="mt-0.5 text-base text-[#4b5563] sm:col-span-2 sm:mt-0">
                {item.meaning}
              </dd>
            </div>
          ))}
        </dl>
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
    </main>
  );
}

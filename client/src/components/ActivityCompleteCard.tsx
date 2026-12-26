import Link from "next/link";

interface ActivityCompleteCardProps {
  completedTitle: string;
  learnedSummary: string;
  nextLabel: string;
  nextHref: string;
  chapterHref: string;
}

export function ActivityCompleteCard({
  completedTitle,
  learnedSummary,
  nextLabel,
  nextHref,
  chapterHref,
}: ActivityCompleteCardProps) {
  return (
    <section className="animate-pop-in rounded-2xl border border-[#86efac] bg-[#f0fdf4] p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-[#15803d]">
        Activity completed ✓
      </p>
      <h2 className="mt-1 text-xl font-bold text-[#14532d]">{completedTitle}</h2>
      <p className="mt-1 text-base text-[#166534]">{learnedSummary}</p>

      <div className="mt-4 flex flex-wrap gap-2.5">
        <Link
          href={nextHref}
          className="inline-flex min-h-[48px] items-center rounded-xl bg-[#15803d] px-5 text-base font-semibold text-white hover:bg-[#166534]"
        >
          {nextLabel} →
        </Link>
        <Link
          href={chapterHref}
          className="inline-flex min-h-[48px] items-center rounded-xl border border-[#86efac] bg-white px-4 text-sm font-semibold text-[#15803d] hover:bg-[#f0fdf4]"
        >
          Back to chapter
        </Link>
      </div>
    </section>
  );
}

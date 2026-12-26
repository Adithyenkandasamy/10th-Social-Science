import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { SUBJECTS, getSubjectChapters, type SubjectId } from "@/lib/content";

export default async function SubjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const subject = SUBJECTS.find((item) => item.id === id);
  if (!subject) {
    notFound();
  }

  const chapters = await getSubjectChapters(subject.id as SubjectId);

  return (
    <main>
      <PageHeader
        backHref="/social-science"
        backLabel="Home"
        breadcrumbs={[{ label: "Home", href: "/social-science" }, { label: subject.name }]}
        title={subject.name}
        subtitle={subject.description}
      />

      {chapters.length === 0 ? (
        <div className="rounded-xl border border-[#e5e7eb] bg-white p-6 text-base text-[#4b5563]">
          Chapters for {subject.name} will be added in Phase 3. Start with History Unit 1 first.
        </div>
      ) : (
        <div className="space-y-3">
          {chapters.map((chapter, idx) => (
            <Link
              key={chapter.id}
              href={`/chapter/${chapter.id}`}
              className="block rounded-xl border border-[#e5e7eb] bg-white p-5 transition-colors hover:border-[#1d4ed8]"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#1d4ed8]">
                    Unit {idx + 1}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-[#111827]">{chapter.title}</h2>
                  <p className="mt-1 text-base text-[#4b5563]">
                    {chapter.notes.length} notes · {chapter.words.length} key words ·{" "}
                    {chapter.questions.filter((q) => q.type === "mcq").length} MCQs ·{" "}
                    {chapter.matches.length} matches
                  </p>
                </div>
                <span className="inline-flex min-h-[44px] items-center rounded-lg bg-[#1d4ed8] px-4 text-base font-semibold text-white">
                  Open
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}

import { notFound } from "next/navigation";
import { getChapterContent } from "@/lib/content";
import { LearnClient } from "@/components/LearnClient";

export default async function LearnPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chapter = await getChapterContent(id);
  if (!chapter) {
    notFound();
  }
  return <LearnClient chapter={chapter} />;
}

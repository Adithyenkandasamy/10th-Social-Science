import { notFound } from "next/navigation";
import { getChapterContent } from "@/lib/content";
import { ChapterHubClient } from "@/components/ChapterHubClient";

export default async function ChapterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chapter = await getChapterContent(id);
  if (!chapter) {
    notFound();
  }
  return <ChapterHubClient chapter={chapter} />;
}

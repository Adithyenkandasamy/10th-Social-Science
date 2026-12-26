import { notFound } from "next/navigation";
import { getChapterContent } from "@/lib/content";
import { PlayClient } from "@/components/PlayClient";

export default async function PlayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chapter = await getChapterContent(id);
  if (!chapter) {
    notFound();
  }
  return <PlayClient chapter={chapter} />;
}

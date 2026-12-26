import { notFound } from "next/navigation";
import { getChapterContent } from "@/lib/content";
import { WriteClient } from "@/components/WriteClient";

export default async function WritePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chapter = await getChapterContent(id);
  if (!chapter) {
    notFound();
  }
  return <WriteClient chapter={chapter} />;
}

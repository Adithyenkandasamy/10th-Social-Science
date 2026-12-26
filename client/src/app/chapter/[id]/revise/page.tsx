import { notFound } from "next/navigation";
import { getChapterContent } from "@/lib/content";
import { ReviseClient } from "@/components/ReviseClient";

export default async function RevisePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chapter = await getChapterContent(id);
  if (!chapter) {
    notFound();
  }
  return <ReviseClient chapter={chapter} />;
}

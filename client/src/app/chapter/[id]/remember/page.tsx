import { notFound } from "next/navigation";
import { getChapterContent } from "@/lib/content";
import { RememberClient } from "@/components/RememberClient";

export default async function RememberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chapter = await getChapterContent(id);
  if (!chapter) {
    notFound();
  }
  return <RememberClient chapter={chapter} />;
}

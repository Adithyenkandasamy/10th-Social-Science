import { SUBJECTS, getChapterContent } from "@/lib/content";
import { HomeClient } from "@/components/HomeClient";

export default async function SocialSciencePage() {
  const featuredChapter = await getChapterContent("history-01");
  return <HomeClient subjects={SUBJECTS} featuredChapter={featuredChapter} isGateway={false} />;
}

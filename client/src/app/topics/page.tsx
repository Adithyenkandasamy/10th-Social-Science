import { SUBJECTS, getChapterContent } from "@/lib/content";
import { TopicsClient } from "@/components/TopicsClient";

export default async function TopicsPage() {
  const ch1 = await getChapterContent("history-01");
  return <TopicsClient subjects={SUBJECTS} chapters={ch1 ? [ch1] : []} />;
}

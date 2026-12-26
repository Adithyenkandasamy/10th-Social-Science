import type { ChapterContent } from "@/lib/content";
import { getDueItemIds, type ChapterProgress } from "@/lib/progress";

export interface RecommendedStep {
  stepKey: "understand" | "practise" | "remember" | "write" | "revise" | "completed";
  label: string;
  reason: string;
  href: string;
  completed: boolean;
}

export function getRecommendedNextStep(
  chapter: ChapterContent,
  prog: ChapterProgress
): RecommendedStep {
  const objectiveCount = chapter.questions.filter((q) => q.type !== "written").length;
  const writtenCount = chapter.questions.filter((q) => q.type === "written").length;
  const dueCount = getDueItemIds(prog).length;

  if (prog.notesRead.length < chapter.notes.length) {
    return {
      stepKey: "understand",
      label: "Understand: Short notes & word meanings",
      reason: `${prog.notesRead.length}/${chapter.notes.length} notes read`,
      href: `/chapter/${chapter.id}/learn`,
      completed: false,
    };
  }

  if (
    prog.mcqCorrect.length < objectiveCount ||
    !prog.matchesCompleted ||
    !prog.timelineCompleted ||
    !prog.mapCompleted
  ) {
    return {
      stepKey: "practise",
      label: "Practise: Quiz, Match, Timeline & Map",
      reason: `${prog.mcqCorrect.length}/${objectiveCount} questions solved`,
      href: `/chapter/${chapter.id}/play`,
      completed: false,
    };
  }

  if (prog.flashcardsDone.length < chapter.events.length) {
    return {
      stepKey: "remember",
      label: "Remember: Flashcards & memory tricks",
      reason: `${prog.flashcardsDone.length}/${chapter.events.length} cards mastered`,
      href: `/chapter/${chapter.id}/remember`,
      completed: false,
    };
  }

  if (prog.writtenDone.length < writtenCount) {
    return {
      stepKey: "write",
      label: "Write: 2 & 5 mark answer practice",
      reason: `${prog.writtenDone.length}/${writtenCount} answers practiced`,
      href: `/chapter/${chapter.id}/write`,
      completed: false,
    };
  }

  if (prog.weakItems.length > 0 || dueCount > 0) {
    return {
      stepKey: "revise",
      label: "Revise: Strengthen missed items",
      reason: `${prog.weakItems.length} missed · ${dueCount} due`,
      href: `/chapter/${chapter.id}/revise`,
      completed: false,
    };
  }

  return {
    stepKey: "completed",
    label: "Chapter complete! Quick Revision",
    reason: "All main activities finished",
    href: `/chapter/${chapter.id}/revise`,
    completed: true,
  };
}

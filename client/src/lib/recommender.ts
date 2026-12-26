import type { ChapterContent } from "@/lib/content";
import { getDueItemIds, type ChapterProgress } from "@/lib/progress";

export interface RecommendedStep {
  stepKey: "understand" | "practise" | "remember" | "write" | "revise" | "completed";
  label: string;
  ctaLabel: string;
  reason: string;
  href: string;
  completed: boolean;
}

export interface DailyPlanItem {
  id: string;
  text: string;
  done: boolean;
  href: string;
}

export function buildDailyStudyPlan(
  chapter: ChapterContent,
  prog: ChapterProgress
): DailyPlanItem[] {
  const unreadNotes = Math.max(0, chapter.notes.length - prog.notesRead.length);
  const objectiveCount = chapter.questions.filter((q) => q.type !== "written").length;
  const remainingQuestions = Math.max(0, objectiveCount - prog.mcqCorrect.length);
  const remainingCards = Math.max(0, chapter.events.length - prog.flashcardsDone.length);
  const dueCount = getDueItemIds(prog).length;

  const items: DailyPlanItem[] = [];

  items.push({
    id: "plan-notes",
    text: unreadNotes > 0 ? `Read ${Math.min(3, unreadNotes)} short notes` : "All short notes read",
    done: unreadNotes === 0,
    href: `/chapter/${chapter.id}/learn`,
  });

  items.push({
    id: "plan-questions",
    text:
      remainingQuestions > 0
        ? `Answer ${Math.min(5, remainingQuestions)} practice questions`
        : "Practice questions completed",
    done: remainingQuestions === 0,
    href: `/chapter/${chapter.id}/play`,
  });

  items.push({
    id: "plan-cards",
    text:
      remainingCards > 0
        ? `Review ${Math.min(3, remainingCards)} flashcards`
        : "All flashcards mastered",
    done: remainingCards === 0,
    href: `/chapter/${chapter.id}/remember`,
  });

  items.push({
    id: "plan-map",
    text: prog.mapCompleted ? "World map activity completed" : "Locate 1 map place",
    done: prog.mapCompleted,
    href: `/chapter/${chapter.id}/play?mode=map`,
  });

  if (prog.weakItems.length > 0 || dueCount > 0) {
    items.push({
      id: "plan-revise",
      text: `Revise ${Math.max(prog.weakItems.length, dueCount)} item(s) to strengthen`,
      done: false,
      href: `/chapter/${chapter.id}/revise`,
    });
  }

  return items;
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
      ctaLabel: "Continue to Understand",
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
      ctaLabel: "Continue to Practise",
      reason: `${prog.mcqCorrect.length}/${objectiveCount} questions solved`,
      href: `/chapter/${chapter.id}/play`,
      completed: false,
    };
  }

  if (prog.flashcardsDone.length < chapter.events.length) {
    return {
      stepKey: "remember",
      label: "Remember: Flashcards & memory tricks",
      ctaLabel: "Continue to Remember",
      reason: `${prog.flashcardsDone.length}/${chapter.events.length} cards mastered`,
      href: `/chapter/${chapter.id}/remember`,
      completed: false,
    };
  }

  if (prog.writtenDone.length < writtenCount) {
    return {
      stepKey: "write",
      label: "Write: 2 & 5 mark answer practice",
      ctaLabel: "Continue to Write",
      reason: `${prog.writtenDone.length}/${writtenCount} answers practiced`,
      href: `/chapter/${chapter.id}/write`,
      completed: false,
    };
  }

  if (prog.weakItems.length > 0 || dueCount > 0) {
    return {
      stepKey: "revise",
      label: "Revise: Strengthen missed items",
      ctaLabel: "Continue to Revise",
      reason: `${prog.weakItems.length} missed · ${dueCount} due`,
      href: `/chapter/${chapter.id}/revise`,
      completed: false,
    };
  }

  return {
    stepKey: "completed",
    label: "Chapter complete! Quick Revision",
    ctaLabel: "Continue to Revise",
    reason: "All main activities finished",
    href: `/chapter/${chapter.id}/revise`,
    completed: true,
  };
}

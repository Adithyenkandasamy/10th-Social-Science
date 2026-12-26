export type SubjectSlug = "history" | "geography" | "civics" | "economics";

export interface SubjectTheme {
  slug: SubjectSlug;
  name: string;
  dotClass: string;
  badgeClass: string;
  borderClass: string;
  softBgClass: string;
  barClass: string;
  ringStroke: string;
  textClass: string;
}

export const SUBJECT_THEMES: Record<SubjectSlug, SubjectTheme> = {
  history: {
    slug: "history",
    name: "History",
    dotClass: "bg-amber-500",
    badgeClass: "bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25",
    borderClass: "border-amber-500/30",
    softBgClass: "bg-amber-50/70 dark:bg-amber-950/25",
    barClass: "bg-amber-500",
    ringStroke: "stroke-amber-500",
    textClass: "text-amber-700 dark:text-amber-400",
  },
  geography: {
    slug: "geography",
    name: "Geography",
    dotClass: "bg-emerald-500",
    badgeClass: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/25",
    borderClass: "border-emerald-500/30",
    softBgClass: "bg-emerald-50/70 dark:bg-emerald-950/25",
    barClass: "bg-emerald-500",
    ringStroke: "stroke-emerald-500",
    textClass: "text-emerald-700 dark:text-emerald-400",
  },
  civics: {
    slug: "civics",
    name: "Civics",
    dotClass: "bg-blue-500",
    badgeClass: "bg-blue-500/12 text-blue-800 dark:text-blue-300 border-blue-500/25",
    borderClass: "border-blue-500/30",
    softBgClass: "bg-blue-50/70 dark:bg-blue-950/25",
    barClass: "bg-blue-500",
    ringStroke: "stroke-blue-500",
    textClass: "text-blue-700 dark:text-blue-400",
  },
  economics: {
    slug: "economics",
    name: "Economics",
    dotClass: "bg-purple-500",
    badgeClass: "bg-purple-500/12 text-purple-800 dark:text-purple-300 border-purple-500/25",
    borderClass: "border-purple-500/30",
    softBgClass: "bg-purple-50/70 dark:bg-purple-950/25",
    barClass: "bg-purple-500",
    ringStroke: "stroke-purple-500",
    textClass: "text-purple-700 dark:text-purple-400",
  },
};

export function getSubjectTheme(slug: string): SubjectTheme {
  const key = slug.toLowerCase() as SubjectSlug;
  return SUBJECT_THEMES[key] ?? SUBJECT_THEMES.history;
}

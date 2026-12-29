export interface SubjectTheme {
  slug: "history" | "geography" | "civics" | "economics";
  name: string;
  hex: string;
  softHex: string;
  badgeStyle: { backgroundColor: string; color: string; borderColor: string };
  accentStyle: { backgroundColor: string; color: string };
  description: string;
}

export const SUBJECT_THEMES: Record<string, SubjectTheme> = {
  history: {
    slug: "history",
    name: "History",
    hex: "#B45309",
    softHex: "#FEF3C7",
    badgeStyle: {
      backgroundColor: "#FEF3C7",
      color: "#92400E",
      borderColor: "#FDE68A",
    },
    accentStyle: { backgroundColor: "#B45309", color: "#FFFFFF" },
    description: "World Wars, Freedom Struggle, and Tamil Nadu transformations.",
  },
  geography: {
    slug: "geography",
    name: "Geography",
    hex: "#0F766E",
    softHex: "#CCFBF1",
    badgeStyle: {
      backgroundColor: "#CCFBF1",
      color: "#115E59",
      borderColor: "#99F6E4",
    },
    accentStyle: { backgroundColor: "#0F766E", color: "#FFFFFF" },
    description: "India's relief, rivers, climate, agriculture, and Tamil Nadu geography.",
  },
  civics: {
    slug: "civics",
    name: "Civics",
    hex: "#2563EB",
    softHex: "#DBEAFE",
    badgeStyle: {
      backgroundColor: "#DBEAFE",
      color: "#1E40AF",
      borderColor: "#BFDBFE",
    },
    accentStyle: { backgroundColor: "#2563EB", color: "#FFFFFF" },
    description: "Indian Constitution, Government structure, and International relations.",
  },
  economics: {
    slug: "economics",
    name: "Economics",
    hex: "#7C3AED",
    softHex: "#EDE9FE",
    badgeStyle: {
      backgroundColor: "#EDE9FE",
      color: "#5B21B6",
      borderColor: "#DDD6FE",
    },
    accentStyle: { backgroundColor: "#7C3AED", color: "#FFFFFF" },
    description: "GDP, Globalization, Food security, Taxation, and Industrial clusters.",
  },
};

export function getSubjectTheme(slug: string): SubjectTheme {
  return SUBJECT_THEMES[slug.toLowerCase()] || SUBJECT_THEMES.history;
}

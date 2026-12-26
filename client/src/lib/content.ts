import fs from "node:fs/promises";
import path from "node:path";

export type SubjectId = "history" | "geography" | "civics" | "economics";

export interface SubjectInfo {
  id: SubjectId;
  name: string;
  description: string;
  availableChapters: string[];
}

export interface ChapterNote {
  id: string;
  text: string;
  page: number;
}

export interface ChapterWord {
  word: string;
  meaning: string;
}

export interface ChapterEvent {
  id: string;
  date: string;
  sortKey: number;
  text: string;
  trick: string;
  page: number;
}

export interface ChapterPlace {
  id: string;
  name: string;
  map: string;
  x: number;
  y: number;
  explanation?: string;
}

export interface ChapterQuestion {
  id: string;
  marks: number;
  type: "mcq" | "fill" | "tf" | "written";
  q: string;
  options: string[];
  answer: string;
  keyPoints: string[];
  hint: string;
  explanation?: string;
  priority: "pass" | "more";
  page: number;
  reviewed: boolean;
}

export interface ChapterMatch {
  left: string;
  right: string;
  page: number;
}

export interface ChapterContent {
  id: string;
  subject: SubjectId;
  title: string;
  status?: string;
  reviewed?: boolean;
  notes: ChapterNote[];
  words: ChapterWord[];
  events: ChapterEvent[];
  places: ChapterPlace[];
  questions: ChapterQuestion[];
  matches: ChapterMatch[];
}

export const SUBJECTS: SubjectInfo[] = [
  {
    id: "history",
    name: "History",
    description: "World wars, Indian freedom movement, and social transformation.",
    availableChapters: ["history-01"],
  },
  {
    id: "geography",
    name: "Geography",
    description: "India's relief, climate, agriculture, resources, and Tamil Nadu.",
    availableChapters: [],
  },
  {
    id: "civics",
    name: "Civics",
    description: "Indian Constitution, Union and State government, and foreign policy.",
    availableChapters: [],
  },
  {
    id: "economics",
    name: "Economics",
    description: "GDP, globalisation, food security, and industrial clusters.",
    availableChapters: [],
  },
];

export async function getChapterContent(
  chapterId: string,
  options: { includeUnpublished?: boolean } = {}
): Promise<ChapterContent | null> {
  if (!/^[a-z0-9-]+$/.test(chapterId)) {
    return null;
  }
  const filePath = path.join(process.cwd(), "public", "content", `${chapterId}.json`);
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw) as ChapterContent;
    if (!options.includeUnpublished && parsed.status !== "published") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getSubjectChapters(subjectId: SubjectId): Promise<ChapterContent[]> {
  const subject = SUBJECTS.find((item) => item.id === subjectId);
  if (!subject) {
    return [];
  }
  const loaded = await Promise.all(subject.availableChapters.map((id) => getChapterContent(id)));
  return loaded.filter((chapter): chapter is ChapterContent => chapter !== null);
}

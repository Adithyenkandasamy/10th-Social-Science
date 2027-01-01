export interface UserProfile {
  id: number;
  email: string;
  name: string;
  school: string | null;
  role: "student" | "admin" | string;
  onboarding_completed: boolean;
  points: number;
  created_at: string;
}

export interface SubjectSummary {
  id: number;
  slug: string;
  name: string;
  color_token: string;
  display_order: number;
  lesson_count: number;
  published_count: number;
  completion_pct: number;
}

export interface LessonSummary {
  id: number;
  lesson_number: number;
  slug: string;
  title: string;
  is_published: boolean;
  has_content: boolean;
  can_open: boolean;
  has_map: boolean;
  learn_pct: number;
  remember_pct: number;
  practice_pct: number;
  write_pct: number;
  total_pct: number;
  stars: number;
}

export interface SubjectDetail extends SubjectSummary {
  lessons: LessonSummary[];
}

export interface LessonSection {
  id?: string;
  title: string;
  bullets: string[];
  note?: string;
  image?: string | null;
  page: number;
}

export interface LessonWord {
  id?: string;
  word: string;
  meaning: string;
  page: number;
}

export interface LessonPerson {
  id?: string;
  name: string;
  role: string;
  image: string | null;
  page: number;
}

export interface LessonTimelineItem {
  id?: string;
  year: string;
  event: string;
  order?: number;
  page: number;
}

export interface LessonMcq {
  id?: string;
  q: string;
  options: string[];
  answer: string;
  explanation?: string;
  page: number;
}

export interface LessonFill {
  id?: string;
  q: string;
  answer: string;
  options?: string[];
  accepted?: string[];
  explanation?: string;
  page: number;
}

export interface LessonStatement {
  id?: string;
  q: string;
  items: string[];
  options: string[];
  answer: string;
  explanation?: string;
  page: number;
  note?: string;
}

export interface LessonMatch {
  id?: string;
  left: string;
  right: string;
  explanation?: string;
  page: number;
}

export interface LessonWrittenPoint {
  id: string;
  text: string;
}

export interface LessonWritten {
  id?: string;
  q: string;
  marks: number;
  answer: string;
  points?: LessonWrittenPoint[];
  memory_trick?: string;
  page: number;
}

export interface LessonMapLocation {
  id: string;
  name: string;
  x: number;
  y: number;
  hint: string;
  page: number;
}

export interface LessonMapData {
  title: string;
  region: string;
  page: number;
  locations: LessonMapLocation[];
}

export interface PracticeAnswerEntry {
  answer: string;
  correct: boolean;
  attempts: number;
}

export interface PracticeState {
  answers: Record<string, PracticeAnswerEntry>;
  need_again: string[];
}

export interface TwoMarkState {
  flashcards_known: string[];
  bowl_solved: string[];
  bowl_attempts: Record<string, number>;
}

export interface FiveMarkState {
  studied_ids: string[];
  match_done: string[];
  choose_done: string[];
  arrange_done: string[];
  attempts: Record<string, number>;
}

export interface RememberState {
  timeline_explored: string[];
  timeline_match_done: boolean;
  timeline_order_done: boolean;
  timeline_attempts: Record<string, number>;
}

export interface MapState {
  checked_ids: string[];
  correct_ids: string[];
  attempts: Record<string, number>;
  completed: boolean;
}

export interface StarDetails {
  learn: boolean;
  questions: boolean;
  timeline_map: boolean;
}

export interface LessonProgressState {
  learn_pct: number;
  remember_pct: number;
  practice_pct: number;
  write_pct: number;
  total_pct: number;
  stars: number;
  star_details: StarDetails;
  completed_sections: string[];
  completed_flashcards: string[];
  one_mark_studied: boolean;
  practice_state: PracticeState;
  two_mark_state: TwoMarkState;
  five_mark_state: FiveMarkState;
  remember_state: RememberState;
  map_state: MapState;
  points_awarded: Record<string, number>;
  points_delta: number;
  user_points: number;
}

export interface LessonDetail {
  subject: string;
  number: number;
  title: string;
  page_range?: { pdf_start: number; pdf_end: number; book_start: number; book_end: number };
  sections: LessonSection[];
  words: LessonWord[];
  people: LessonPerson[];
  timeline: LessonTimelineItem[];
  mcq: LessonMcq[];
  fill: LessonFill[];
  statements: LessonStatement[];
  match: LessonMatch[];
  written: LessonWritten[];
  map?: LessonMapData;
  progress: LessonProgressState;
}

export interface HomeTask {
  id: string;
  title: string;
  done: boolean;
  progress_text: string;
}

export interface HomeRecentLesson {
  subject: string;
  subject_name: string;
  lesson_number: number;
  title: string;
  total_pct: number;
  stars: number;
}

export interface HomeOverview {
  points: number;
  streak_days: number;
  active_dates: string[];
  today_minutes: number;
  today_sections: number;
  today_questions: number;
  today_tasks: HomeTask[];
  recently_studied: HomeRecentLesson[];
  subjects: SubjectSummary[];
}

export type MapId = "world" | "india_political" | "india_rivers_lakes" | "tamil_nadu";

export interface MapPlace {
  id: string;
  name: string;
  category: string;
  lessons: string[];
  lat: number;
  lon: number;
  x: number;
  y: number;
  fact: string;
  page: number;
}

export interface MapSummary {
  id: MapId;
  title: string;
  subtitle: string;
  source: string;
  place_count: number;
  learned_count: number;
  tested_count: number;
}

export interface MapDetail {
  id: MapId;
  title: string;
  subtitle: string;
  source: string;
  viewBox: { width: number; height: number };
  bounds: { lonMin: number; lonMax: number; latMin: number; latMax: number };
  places: MapPlace[];
  progress: {
    learned_ids: string[];
    correct_ids: string[];
    attempts: Record<string, number>;
  };
}

export interface MapCheckResponse {
  map_id: string;
  action: "learn" | "test";
  place_id: string;
  tapped_id: string | null;
  correct: boolean;
  points_delta: number;
  user_points: number;
  progress: {
    learned_ids: string[];
    correct_ids: string[];
    attempts: Record<string, number>;
  };
}

export interface TestQuestion {
  id: string;
  kind: "mcq" | "fill" | "stmt" | "match" | "timeline";
  prompt: string;
  items: string[];
  options: string[];
  page: number;
  correct_answer?: string;
  accepted?: string[];
  explanation?: string;
}

export interface TestOptionLesson {
  lesson_number: number;
  title: string;
  question_count: number;
  kinds: string[];
}

export interface TestOptionSubject {
  slug: string;
  name: string;
  lessons: TestOptionLesson[];
}

export interface TestOptions {
  subjects: TestOptionSubject[];
}

export interface TestPaper {
  test_id: string;
  subject: string;
  lesson_number: number;
  lesson_title: string;
  questions: TestQuestion[];
}

export interface TestQuestionResult {
  id: string;
  prompt: string;
  chosen: string;
  correct_answer: string;
  is_correct: boolean;
  explanation: string;
  points_earned: number;
}

export interface TestSubmitResult {
  score: number;
  total: number;
  pct: number;
  points_delta: number;
  user_points: number;
  results: TestQuestionResult[];
}

export interface AdminStudentSummary {
  id: number;
  name: string;
  email: string;
  school: string | null;
  onboarding_completed: boolean;
  points: number;
  overall_completion_pct: number;
  lessons_started: number;
  today_minutes: number;
  today_sections: number;
  today_questions: number;
  today_score_pct: number | null;
  total_minutes: number;
  total_questions: number;
  overall_score_pct: number | null;
  streak_days: number;
  last_active_date: string | null;
  inactive_3_plus_days: boolean;
  created_at: string;
}

export interface AdminDashboard {
  total_students: number;
  active_today: number;
  average_completion_pct: number;
  available_lessons: number;
  inactive_3_plus_count: number;
  hardest_lessons: {
    subject: string;
    lesson_number: number;
    title: string;
    avg_completion_pct: number;
    accuracy_pct: number | null;
    questions_answered: number;
  }[];
}

function resolveApiBase(): string {
  if (typeof window !== "undefined") return "/backend";
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim() || "http://127.0.0.1:8000";
  return configured.replace(/\/+$/, "");
}

export function lessonImageUrl(subject: string, number: number, filename: string): string {
  return `${resolveApiBase()}/lessons/${encodeURIComponent(subject)}/${number}/images/${encodeURIComponent(filename)}`;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const base = resolveApiBase();
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const controller = !init.signal ? new AbortController() : null;
  const timeoutId =
    controller && typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), 15000)
      : null;

  try {
    const res = await fetch(`${base}${normalized}`, {
      ...init,
      signal: init.signal ?? controller?.signal,
      cache: "no-store",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    });
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try {
        const data = await res.json();
        if (typeof data?.detail === "string") msg = data.detail;
      } catch {}
      throw new Error(msg);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Request timed out. Please try again.");
    }
    throw err;
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
}

export async function loginWithGoogleToken(idToken: string): Promise<UserProfile> {
  const data = await apiFetch<{ user: UserProfile }>("/auth/google", {
    method: "POST",
    body: JSON.stringify({ id_token: idToken }),
  });
  return data.user;
}

export async function fetchMe(): Promise<UserProfile> {
  const data = await apiFetch<{ user: UserProfile }>("/auth/me");
  return data.user;
}

export async function completeOnboarding(name: string, school: string): Promise<UserProfile> {
  const data = await apiFetch<{ user: UserProfile }>("/auth/onboarding", {
    method: "POST",
    body: JSON.stringify({ name, school }),
  });
  return data.user;
}

export async function logoutSession(): Promise<void> {
  await apiFetch("/auth/logout", { method: "POST" });
}

export function fetchHomeOverview(): Promise<HomeOverview> {
  return apiFetch("/home");
}

export function fetchSubjects(): Promise<SubjectSummary[]> {
  return apiFetch("/subjects");
}

export function fetchSubjectDetail(slug: string): Promise<SubjectDetail> {
  return apiFetch(`/subjects/${encodeURIComponent(slug)}`);
}

export function fetchLessonDetail(subject: string, number: number): Promise<LessonDetail> {
  return apiFetch(`/lessons/${encodeURIComponent(subject)}/${number}`);
}

export function saveLessonProgress(
  subject: string,
  number: number,
  payload: Record<string, unknown>,
): Promise<LessonProgressState> {
  return apiFetch(`/lessons/${encodeURIComponent(subject)}/${number}/progress`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchMapsList(): Promise<MapSummary[]> {
  return apiFetch("/maps");
}

export function fetchMapDetail(mapId: MapId): Promise<MapDetail> {
  return apiFetch(`/maps/${encodeURIComponent(mapId)}`);
}

export function checkMapPlace(
  mapId: MapId,
  payload: { action: "learn" | "test"; place_id: string; tapped_id?: string },
): Promise<MapCheckResponse> {
  return apiFetch(`/maps/${encodeURIComponent(mapId)}/check`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchTestOptions(): Promise<TestOptions> {
  return apiFetch("/test/options");
}

export function startRandomTest(payload: {
  subject: string;
  lesson_numbers: number[];
  kinds: string[];
  count: number;
}): Promise<TestPaper> {
  return apiFetch("/test/start", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function submitRandomTest(
  testId: string,
  answers: { id: string; answer: string }[],
): Promise<TestSubmitResult> {
  return apiFetch("/test/submit", {
    method: "POST",
    body: JSON.stringify({ test_id: testId, answers }),
  });
}

export function fetchLessonTest(subject: string, number: number): Promise<TestPaper> {
  return apiFetch(`/test/${encodeURIComponent(subject)}/${number}`);
}

export function submitLessonTest(
  subject: string,
  number: number,
  answers: { id: string; answer: string }[],
): Promise<TestSubmitResult> {
  return apiFetch(`/test/${encodeURIComponent(subject)}/${number}/submit`, {
    method: "POST",
    body: JSON.stringify({ answers }),
  });
}

export function fetchAdminDashboard(): Promise<AdminDashboard> {
  return apiFetch("/admin/dashboard");
}

export function fetchAdminStudents(
  search = "",
  inactiveOnly = false,
): Promise<AdminStudentSummary[]> {
  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim());
  if (inactiveOnly) params.set("inactive_only", "true");
  const qs = params.toString();
  return apiFetch(`/admin/students${qs ? `?${qs}` : ""}`);
}

export interface UserProfile {
  id: number;
  email: string;
  name: string;
  school: string | null;
  role: "student" | "admin" | string;
  onboarding_completed: boolean;
  created_at: string;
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
  stars?: number;
}

export interface SubjectSummary {
  id: number;
  slug: string;
  name: string;
  color_token: "amber" | "green" | "blue" | "purple" | string;
  display_order: number;
  lesson_count: number;
  published_count: number;
  completion_pct: number;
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
  check?: boolean;
}

export interface LessonWord {
  id?: string;
  word: string;
  meaning: string;
  page: number;
  check?: boolean;
}

export interface LessonPerson {
  id?: string;
  name: string;
  role: string;
  image: string | null;
  page: number;
  check?: boolean;
}

export interface LessonTimelineItem {
  id?: string;
  year: string;
  event: string;
  order?: number;
  page: number;
  check?: boolean;
}

export interface LessonMcq {
  id?: string;
  q: string;
  options: string[];
  answer: string;
  explanation?: string;
  page: number;
  check?: boolean;
}

export interface LessonFill {
  id?: string;
  q: string;
  answer: string;
  options?: string[];
  accepted?: string[];
  explanation?: string;
  page: number;
  check?: boolean;
}

export interface LessonStatement {
  id?: string;
  q: string;
  items: string[];
  options: string[];
  answer: string;
  explanation?: string;
  page: number;
  check?: boolean;
  note?: string;
}

export interface LessonMatch {
  id?: string;
  left: string;
  right: string;
  explanation?: string;
  page: number;
  check?: boolean;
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
  check?: boolean;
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

export interface PracticeFillEntry {
  text: string;
  checked: boolean;
}

export interface PracticeAnswerEntry {
  answer: string;
  correct: boolean;
  attempts: number;
}

export interface PracticeState {
  answers?: Record<string, PracticeAnswerEntry>;
  need_again?: string[];
  mcq: Record<string, string>;
  fill: Record<string, PracticeFillEntry>;
  stmt: Record<string, string>;
  match: Record<string, string>;
  match_checked: boolean;
}

export interface WrittenItemState {
  revealed_points?: string[];
  arranged?: boolean;
  trick_shown?: boolean;
  status?: "got_it" | "need_again" | null;
  completed: boolean;
  draft: string;
  revealed: boolean;
}

export type WrittenStateMap = Record<string, WrittenItemState>;

export interface RememberState {
  timeline_explored: string[];
  timeline_order_done: boolean;
}

export interface MapState {
  checked_ids: string[];
  correct_ids: string[];
  completed: boolean;
}

export interface StarDetails {
  learn: boolean;
  questions: boolean;
  timeline_map: boolean;
}

export interface PracticeItemUpdatePayload {
  kind: "mcq" | "fill" | "stmt" | "match";
  index: number;
  answer: string;
  checked?: boolean;
}

export interface WrittenItemUpdatePayload {
  index: number;
  draft?: string;
  revealed?: boolean;
  completed?: boolean;
}

export interface LessonProgressUpdatePayload {
  completed_section_id?: string;
  completed_section_index?: number;
  completed_flashcard_id?: string;
  completed_flashcard?: string;
  practice_answer?: {
    question_id: string;
    kind: "mcq" | "fill" | "stmt" | "match";
    answer: string;
    is_correct?: boolean;
    need_again?: boolean;
  };
  practice_items?: PracticeItemUpdatePayload[];
  match_checked?: boolean;
  written_progress?: {
    question_id: string;
    revealed_point_id?: string;
    arranged?: boolean;
    trick_shown?: boolean;
    status?: "got_it" | "need_again";
  };
  written_item?: WrittenItemUpdatePayload;
  timeline_explored_id?: string;
  timeline_order_done?: boolean;
  map_check?: {
    location_id: string;
    tapped_id: string;
  };
  need_again_update?: {
    item_id: string;
    need_again: boolean;
  };
}

export interface LessonProgressState {
  learn_pct: number;
  remember_pct: number;
  practice_pct: number;
  write_pct: number;
  total_pct: number;
  stars?: number;
  star_details?: StarDetails;
  completed_sections?: string[];
  completed_flashcards?: string[];
  practice_state?: PracticeState;
  written_state?: WrittenStateMap;
  remember_state?: RememberState;
  map_state?: MapState;
  revision_items?: string[];
  answered_keys_today?: string[];
}

export interface LessonDetail {
  verified?: boolean;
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

export interface RevisionItem {
  subject: string;
  subject_name: string;
  lesson_number: number;
  lesson_title: string;
  item_id: string;
  item_type: "practice" | "written";
  label: string;
}

export interface DailySummary {
  study_date: string;
  minutes_spent: number;
  sections_completed: number;
  questions_answered: number;
  questions_correct: number;
  score_pct: number | null;
  streak_qualified: boolean;
  streak_days: number;
  active_dates: string[];
}

function resolveApiBase(): string {
  // In the browser, use Next.js same-origin rewrite (/backend -> FastAPI) so httpOnly cookies
  // and requests never break across localhost vs 127.0.0.1 or CORS preflights.
  if (typeof window !== "undefined") {
    return "/backend";
  }
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim() || "http://127.0.0.1:8000";
  return configured.replace(/\/+$/, "");
}

export function lessonImageUrl(subject: string, number: number, filename: string): string {
  return `${resolveApiBase()}/lessons/${encodeURIComponent(subject)}/${number}/images/${encodeURIComponent(filename)}`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const base = resolveApiBase();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const res = await fetch(`${base}${normalizedPath}`, {
    ...init,
    cache: "no-store",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      }
    } catch {
      // Ignore JSON parse errors on error responses
    }
    throw new ApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

export async function loginWithGoogleToken(idToken: string): Promise<UserProfile> {
  const data = await apiFetch<{ user: UserProfile }>("/auth/google", {
    method: "POST",
    body: JSON.stringify({ id_token: idToken }),
  });
  return data.user;
}

export async function fetchCurrentUser(): Promise<UserProfile | null> {
  try {
    const data = await apiFetch<{ user: UserProfile }>("/auth/me");
    return data.user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export async function updateStudentProfile(payload: { name: string; school: string }): Promise<UserProfile> {
  const data = await apiFetch<{ user: UserProfile }>("/auth/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function logoutSession(): Promise<void> {
  await apiFetch<{ ok: boolean }>("/auth/logout", {
    method: "POST",
  });
}

export async function fetchSubjects(): Promise<SubjectSummary[]> {
  return apiFetch<SubjectSummary[]>("/subjects");
}

export async function fetchSubjectDetail(slug: string): Promise<SubjectDetail> {
  return apiFetch<SubjectDetail>(`/subjects/${encodeURIComponent(slug)}`);
}

export async function fetchLessonDetail(subject: string, number: number): Promise<LessonDetail> {
  return apiFetch<LessonDetail>(`/lessons/${encodeURIComponent(subject)}/${number}`);
}

export async function saveLessonProgress(
  subject: string,
  number: number,
  payload: LessonProgressUpdatePayload,
): Promise<LessonProgressState & { lesson_id: number }> {
  return apiFetch<LessonProgressState & { lesson_id: number }>(
    `/lessons/${encodeURIComponent(subject)}/${number}/progress`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function recordTrackingActivity(payload: {
  subject?: string;
  lesson_number?: number;
  kind: "minutes" | "section" | "question";
  amount?: number;
  correct_count?: number;
  item_key?: string;
  item_keys?: string[];
  item_correct?: boolean[];
}): Promise<DailySummary> {
  return apiFetch<DailySummary>("/tracking/activity", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchTodayTracking(): Promise<DailySummary> {
  return apiFetch<DailySummary>("/tracking/today");
}

export async function fetchRevisionList(): Promise<RevisionItem[]> {
  return apiFetch<RevisionItem[]>("/revision");
}

export interface AdminHardestLesson {
  subject: string;
  lesson_number: number;
  title: string;
  avg_completion_pct: number;
  accuracy_pct: number | null;
  questions_answered: number;
}

export interface AdminDashboard {
  total_students: number;
  active_today: number;
  average_completion_pct: number;
  available_lessons: number;
  inactive_3_plus_count: number;
  hardest_lessons: AdminHardestLesson[];
}

export interface AdminStudentSummary {
  id: number;
  name: string;
  email: string;
  school: string | null;
  onboarding_completed: boolean;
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

export interface AdminStudentLessonProgress {
  lesson_id: number;
  subject: string;
  subject_name: string;
  lesson_number: number;
  title: string;
  learn_pct: number;
  remember_pct: number;
  practice_pct: number;
  write_pct: number;
  total_pct: number;
  updated_at: string | null;
}

export interface AdminStudentDay {
  study_date: string;
  minutes_spent: number;
  sections_completed: number;
  questions_answered: number;
  questions_correct: number;
  score_pct: number | null;
  streak_qualified: boolean;
}

export interface AdminStudentDetail {
  student: AdminStudentSummary;
  lessons: AdminStudentLessonProgress[];
  recent_days: AdminStudentDay[];
}

export async function fetchAdminDashboard(): Promise<AdminDashboard> {
  return apiFetch<AdminDashboard>("/admin/dashboard");
}

export async function fetchAdminStudents(): Promise<AdminStudentSummary[]> {
  return apiFetch<AdminStudentSummary[]>("/admin/students");
}

export async function fetchAdminStudentDetail(userId: number): Promise<AdminStudentDetail> {
  return apiFetch<AdminStudentDetail>(`/admin/students/${userId}`);
}

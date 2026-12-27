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
  title: string;
  bullets: string[];
  note?: string;
  image?: string | null;
  page: number;
  check?: boolean;
}

export interface LessonWord {
  word: string;
  meaning: string;
  page: number;
  check?: boolean;
}

export interface LessonPerson {
  name: string;
  role: string;
  image: string | null;
  page: number;
  check?: boolean;
}

export interface LessonTimelineItem {
  year: string;
  event: string;
  page: number;
  check?: boolean;
}

export interface LessonMcq {
  q: string;
  options: string[];
  answer: string;
  page: number;
  check?: boolean;
}

export interface LessonFill {
  q: string;
  answer: string;
  page: number;
  check?: boolean;
}

export interface LessonStatement {
  q: string;
  items: string[];
  options: string[];
  answer: string;
  page: number;
  check?: boolean;
  note?: string;
}

export interface LessonMatch {
  left: string;
  right: string;
  page: number;
  check?: boolean;
}

export interface LessonWritten {
  q: string;
  marks: number;
  answer: string;
  page: number;
  check?: boolean;
}

export interface LessonProgressState {
  learn_pct: number;
  remember_pct: number;
  practice_pct: number;
  write_pct: number;
  total_pct: number;
  completed_sections?: number[];
  answered_keys_today?: string[];
}

export interface LessonDetail {
  verified: boolean;
  is_admin_preview?: boolean;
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
  progress: LessonProgressState;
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
  payload: Partial<
    Pick<LessonProgressState, "learn_pct" | "remember_pct" | "practice_pct" | "write_pct">
  > & { completed_section_index?: number },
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

export interface AdminLessonListItem {
  subject: string;
  subject_name: string;
  number: number;
  title: string;
  verified: boolean;
  sections_count: number;
  check_count: number;
  notes_count: number;
  page_range?: { pdf_start: number; pdf_end: number; book_start: number; book_end: number } | null;
}

export async function fetchAdminLessons(): Promise<AdminLessonListItem[]> {
  return apiFetch<AdminLessonListItem[]>("/admin/lessons");
}

export async function fetchAdminLesson(subject: string, number: number): Promise<LessonDetail> {
  return apiFetch<LessonDetail>(`/admin/lessons/${encodeURIComponent(subject)}/${number}`);
}

export async function saveAdminLesson(
  subject: string,
  number: number,
  lesson: LessonDetail,
): Promise<LessonDetail> {
  return apiFetch<LessonDetail>(`/admin/lessons/${encodeURIComponent(subject)}/${number}`, {
    method: "PUT",
    body: JSON.stringify({
      title: lesson.title,
      sections: lesson.sections,
      words: lesson.words,
      people: lesson.people,
      timeline: lesson.timeline,
      mcq: lesson.mcq,
      fill: lesson.fill,
      statements: lesson.statements,
      match: lesson.match,
      written: lesson.written,
    }),
  });
}

export async function verifyAdminLesson(
  subject: string,
  number: number,
  verified: boolean,
): Promise<{ subject: string; number: number; verified: boolean }> {
  return apiFetch<{ subject: string; number: number; verified: boolean }>(
    `/admin/lessons/${encodeURIComponent(subject)}/${number}/verify`,
    {
      method: "POST",
      body: JSON.stringify({ verified }),
    },
  );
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
  verified_lessons: number;
  total_lessons_with_content: number;
  inactive_3_plus_count: number;
  hardest_lessons: AdminHardestLesson[];
}

export interface AdminStudentSummary {
  id: number;
  name: string;
  email: string;
  school: string | null;
  is_blocked: boolean;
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

export async function toggleBlockStudent(
  userId: number,
  blocked: boolean,
): Promise<{ id: number; is_blocked: boolean }> {
  return apiFetch<{ id: number; is_blocked: boolean }>(`/admin/students/${userId}/block`, {
    method: "POST",
    body: JSON.stringify({ blocked }),
  });
}

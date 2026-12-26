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

function resolveApiBase(): string {
  // In the browser, use Next.js same-origin rewrite (/backend -> FastAPI) so httpOnly cookies
  // and requests never break across localhost vs 127.0.0.1 or CORS preflights.
  if (typeof window !== "undefined") {
    return "/backend";
  }
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim() || "http://127.0.0.1:8000";
  return configured.replace(/\/+$/, "");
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

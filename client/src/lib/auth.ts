"use client";

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  role: "student" | "teacher" | "admin";
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export interface AdminStudentRow {
  id: number;
  username: string;
  displayName: string;
  streak: number;
  lastStudyDate: string;
  progress: Record<
    string,
    {
      notesRead?: string[];
      flashcardsDone?: string[];
      mcqAttempts?: number;
      mcqHits?: number;
    }
  >;
  updatedAt: string | null;
}

const AUTH_KEY = "tn10_auth_v1";
export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

export function getAuth(): AuthSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed.token || !parsed.user) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveAuth(session: AuthSession): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(AUTH_KEY, JSON.stringify(session));
  }
}

export function clearAuth(): void {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(AUTH_KEY);
  }
}

export async function registerStudent(
  username: string,
  displayName: string,
  password: string
): Promise<AuthSession> {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, displayName, password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || "Could not create account.");
  }
  saveAuth(data as AuthSession);
  return data as AuthSession;
}

export async function loginUser(username: string, password: string): Promise<AuthSession> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || "Invalid username or password.");
  }
  saveAuth(data as AuthSession);
  return data as AuthSession;
}

export async function fetchAdminStudents(token: string): Promise<AdminStudentRow[]> {
  const res = await fetch(`${API_BASE}/admin/students`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || "Could not load student streaks.");
  }
  return data as AdminStudentRow[];
}

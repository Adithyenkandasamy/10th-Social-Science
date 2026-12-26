"use client";

import { signOut as firebaseSignOut } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  role: "student" | "teacher" | "admin";
  schoolName?: string;
  standard?: string;
  medium?: string;
  onboardingCompleted?: boolean;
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
    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      void firebaseSignOut(fbAuth).catch(() => undefined);
    }
  }
}

export async function loginWithFirebaseToken(idToken: string): Promise<AuthSession> {
  const res = await fetch(`${API_BASE}/auth/firebase`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || "Could not sign in with Google.");
  }
  saveAuth(data as AuthSession);
  return data as AuthSession;
}

export async function checkGoogleAuthStatus(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/auth/google/status`);
    if (!res.ok) return false;
    const data = (await res.json()) as { configured?: boolean };
    return Boolean(data.configured);
  } catch {
    return false;
  }
}

export function getGoogleLoginUrl(): string {
  return `${API_BASE}/auth/google/login`;
}

export async function fetchMe(token: string): Promise<AuthUser> {
  const res = await fetch(`${API_BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || "Could not verify your session.");
  }
  return data as AuthUser;
}

export async function completeOnboarding(
  token: string,
  displayName: string,
  schoolName: string
): Promise<AuthUser> {
  const res = await fetch(`${API_BASE}/me/onboarding`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ displayName, schoolName }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || "Could not save your profile.");
  }
  const user = data as AuthUser;
  saveAuth({ token, user });
  return user;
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

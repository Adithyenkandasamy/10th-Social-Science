"use client";

export const API_BASE =
  (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001").replace(/\/+$/, "");

let lastHealthCheckAt = 0;
let lastHealthOk = true;

export async function checkBackendHealth(force = false): Promise<boolean> {
  if (typeof window === "undefined" || !navigator.onLine) {
    lastHealthOk = false;
    return false;
  }
  const now = Date.now();
  if (!force && now - lastHealthCheckAt < 15_000) {
    return lastHealthOk;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${API_BASE}/health`, {
      method: "GET",
      signal: controller.signal,
    });
    lastHealthOk = res.ok;
  } catch {
    lastHealthOk = false;
  } finally {
    clearTimeout(timer);
    lastHealthCheckAt = now;
  }
  return lastHealthOk;
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new Error(
      "Could not reach the sync server right now. Your progress is still saved on this device."
    );
  }
}

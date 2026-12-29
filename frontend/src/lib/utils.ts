import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let s = (seed * 9301 + 49297) >>> 0;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function shuffleOptions<T>(items: T[], retrySeed: number): T[] {
  if (items.length <= 1 || retrySeed <= 0) return items;
  const prev = retrySeed === 1 ? items : shuffleOptions(items, retrySeed - 1);
  const next = seededShuffle(items, retrySeed + 1);
  if (next.every((item, idx) => item === prev[idx])) {
    const first = next.shift();
    if (first !== undefined) next.push(first);
  }
  return next;
}

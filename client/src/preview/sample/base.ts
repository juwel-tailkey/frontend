/**
 * Helpers for the example figures shown while a report isn't built yet.
 * Everything is deterministic: the same filters always give the same numbers.
 */

export function seeded(key: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 2246822507) + 0x6d2b79f5) >>> 0;
    state = Math.imul(state ^ (state >>> 13), 3266489909) >>> 0;
    return ((state ^ (state >>> 16)) >>> 0) / 4294967296;
  };
}

export function parseDay(value: string): Date {
  return new Date(`${value}T00:00:00`);
}

export function toDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function daysBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

/** Relative conversion level by month (Jan–Dec), 100 = an average month. */
export const MONTH_INDEX = [92, 97, 108, 101, 88, 95, 90, 84, 104, 109, 118, 79];
/** Relative level by weekday, Monday first. */
const WEEKDAY = [1.12, 1.18, 1.15, 1.05, 0.97, 0.72, 0.68];

export function dailyLevel(date: Date, base: number): number {
  return base * (MONTH_INDEX[date.getMonth()] / 100) * WEEKDAY[(date.getDay() + 6) % 7];
}

export function payloadRange(payload: Record<string, unknown>): { start: Date; end: Date } {
  const start = typeof payload.start === "string" ? parseDay(payload.start) : addDays(new Date(), -29);
  const end = typeof payload.end === "string" ? parseDay(payload.end) : new Date();
  return { start, end };
}

export const SAMPLE_SOURCE = "Example figures from Tailkey";

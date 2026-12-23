import { addDays, daysBetween, eachDay, weekStart } from "./dates";

export type Point = { date: string; value: number | null };

export const mean = (values: (number | null | undefined)[]): number | null => {
  const found = values.filter((v): v is number => v != null);
  return found.length ? found.reduce((a, b) => a + b, 0) / found.length : null;
};

/** One point per calendar day, null where nothing was measured. */
export function fill(points: Point[], from: string, to: string): Point[] {
  const known = new Map(points.map((p) => [p.date, p.value]));
  return eachDay(from, to).map((date) => ({ date, value: known.get(date) ?? null }));
}

/** Trailing mean, null until `minimum` days in the window have data. */
export function rolling(values: (number | null)[], window = 7, minimum = 3): (number | null)[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1);
    return slice.filter((v) => v != null).length >= minimum ? mean(slice) : null;
  });
}

export type Bucket = "day" | "week" | "month";

/** First day of the bucket holding `date`; weeks start on Monday. */
export const bucketStart = (date: string, bucket: Bucket): string =>
  bucket === "day" ? date : bucket === "week" ? weekStart(date) : `${date.slice(0, 7)}-01`;

export function group<T extends { date: string }>(days: T[], bucket: Bucket): { date: string; days: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const day of days) {
    const key = bucketStart(day.date, bucket);
    const members = groups.get(key);
    if (members) members.push(day);
    else groups.set(key, [day]);
  }
  return [...groups].map(([date, days]) => ({ date, days }));
}

export const RANGES = {
  "30d": { label: "30 days", days: 30 },
  "90d": { label: "90 days", days: 90 },
  "1y": { label: "1 year", days: 365 },
  all: { label: "All time", days: null },
} as const;

export type RangeKey = keyof typeof RANGES;

export type Span = {
  key: RangeKey; from: string; to: string; bucket: Bucket;
  /** The equally long period just before, for comparisons. Null for all time. */
  before: { from: string; to: string } | null;
};

export function span(param: unknown, first: string, last: string, fallback: RangeKey = "90d"): Span {
  const key = typeof param === "string" && Object.hasOwn(RANGES, param) ? (param as RangeKey) : fallback;
  const { days } = RANGES[key];
  if (days === null) return { key, from: first, to: last, bucket: daysBetween(first, last) > 500 ? "month" : "week", before: null };
  const from = addDays(last, 1 - days);
  return {
    key, from, to: last, bucket: days > 100 ? "week" : "day",
    before: { from: addDays(from, -days), to: addDays(from, -1) },
  };
}

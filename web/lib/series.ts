import { addDays, eachDay, weekStart } from "./dates";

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

/** Ranges, and the groupings that stay readable for each. The first is the default. */
export const RANGES = {
  "7d": { label: "7 days", days: 7, buckets: ["day"] },
  "30d": { label: "30 days", days: 30, buckets: ["day", "week"] },
  "90d": { label: "90 days", days: 90, buckets: ["day", "week", "month"] },
  "1y": { label: "1 year", days: 365, buckets: ["week", "day", "month"] },
  all: { label: "All time", days: null, buckets: ["month", "week"] },
} as const satisfies Record<string, { label: string; days: number | null; buckets: readonly Bucket[] }>;

export type RangeKey = keyof typeof RANGES;

export type Span = {
  key: RangeKey; from: string; to: string; bucket: Bucket;
  /** The grouping asked for in the URL, if it suits this range. */
  chosen: Bucket | null;
  /** The equally long period just before, for comparisons. Null for all time. */
  before: { from: string; to: string } | null;
};

export const bucketsFor = (key: RangeKey): readonly Bucket[] => RANGES[key].buckets;

export function span(
  query: { range?: unknown; by?: unknown }, first: string, last: string, fallback: RangeKey = "90d",
): Span {
  const { range, by } = query;
  const key = typeof range === "string" && Object.hasOwn(RANGES, range) ? (range as RangeKey) : fallback;
  const { days } = RANGES[key];
  const chosen = bucketsFor(key).find((b) => b === by) ?? null;
  const bucket = chosen ?? bucketsFor(key)[0];
  if (days === null) return { key, from: first, to: last, bucket, chosen, before: null };
  const from = addDays(last, 1 - days);
  return { key, from, to: last, bucket, chosen, before: { from: addDays(from, -days), to: addDays(from, -1) } };
}

/** The best mean over `window` consecutive values, and the index where that stretch ended. */
export function bestStretch(values: number[], window: number): { value: number; end: number } | null {
  let best: { value: number; end: number } | null = null;
  for (let end = window - 1; end < values.length; end++) {
    const value = mean(values.slice(end - window + 1, end + 1))!;
    if (!best || value > best.value) best = { value, end };
  }
  return best;
}

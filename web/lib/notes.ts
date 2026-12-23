/** What a day can be tagged with. The keys are stored, so don't rename them. */
export const TAGS = {
  sick: "Sick",
  sore: "Sore or injured",
  travel: "Traveling",
  altitude: "High altitude",
  alcohol: "Alcohol",
  stress: "Stressful",
} as const;
export type Tag = keyof typeof TAGS;
export type Note = { tags: Tag[]; text?: string };

export const NOTE_MIN_DAYS = 5; // as in ingest/src/fitness_ingest/derive.py
export const isTag = (value: unknown): value is Tag => typeof value === "string" && Object.hasOwn(TAGS, value);

const METRICS: Record<string, { label: string; unit: string; digits: number; scale?: number; better: "up" | "down" }> = {
  hrv: { label: "HRV", unit: "ms", digits: 0, better: "up" },
  rhr: { label: "Resting heart rate", unit: "bpm", digits: 1, better: "down" },
  sleep_h: { label: "Sleep", unit: "min", digits: 0, scale: 60, better: "up" },
  sleep_score: { label: "Sleep score", unit: "points", digits: 0, better: "up" },
};

export type Effect = { tag: Tag; metric: string; n: number; difference: number; clear: number };

export function describeEffect({ metric, difference }: Effect) {
  const { label, unit, digits, scale = 1, better } = METRICS[metric];
  const value = difference * scale;
  return { label, text: `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)} ${unit}`, good: value > 0 === (better === "up") };
}

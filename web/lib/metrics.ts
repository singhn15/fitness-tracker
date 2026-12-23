import type { Fmt, Units } from "./format";

export type Metric = {
  label: string;
  sql: string; // expression over `daily d LEFT JOIN derived v`
  fmt: Fmt;
  us?: { scale: number; fmt: Fmt };
  better: "up" | "down" | null;
  /** Accumulates through the day, so an unfinished day would look artificially low. */
  accumulates?: boolean;
  bar?: boolean;
  sparse?: boolean;
  about: string;
};

const m = <K extends string>(metrics: Record<K, Metric>) => metrics;

export const METRICS = m({
  readiness: {
    label: "Readiness", sql: "v.readiness", fmt: {}, better: "up",
    about: "Your HRV, sleep, resting heart rate and training load combined, 0 to 100.",
  },
  hrv: {
    label: "HRV", sql: "d.hrv", fmt: { unit: "ms" }, better: "up",
    about: "Overnight average. Higher than your own norm usually means better recovery.",
  },
  rhr: {
    label: "Resting heart rate", sql: "d.rhr", fmt: { unit: "bpm" }, better: "down",
    about: "Tends to fall as fitness improves and rise with fatigue, stress or illness.",
  },
  sleep: {
    label: "Sleep", sql: "d.sleep_s / 3600.0", fmt: { style: "hours" }, better: "up",
    about: "Time asleep at night, not counting naps.",
  },
  sleep_score: {
    label: "Sleep score", sql: "d.sleep_score", fmt: {}, better: "up",
    about: "Garmin's 0 to 100 rating of duration, stages and restlessness.",
  },
  stress: {
    label: "Stress", sql: "d.stress_avg", fmt: {}, better: "down", accumulates: true,
    about: "Garmin's all-day average from heart rate variability. It reflects physical load too.",
  },
  battery: {
    label: "Body Battery peak", sql: "d.bb_max", fmt: {}, better: "up", accumulates: true,
    about: "The highest your Body Battery reached that day.",
  },
  respiration: {
    label: "Respiration", sql: "d.resp_avg", fmt: { unit: "brpm" }, better: null,
    about: "Average waking breaths per minute. A sudden rise can accompany illness.",
  },
  steps: {
    label: "Steps", sql: "d.steps", fmt: {}, better: "up", accumulates: true, bar: true,
    about: "Total steps per day.",
  },
  intensity: {
    label: "Intensity minutes", sql: "d.moderate_min + 2 * d.vigorous_min", fmt: { unit: "min" },
    better: "up", accumulates: true, bar: true,
    about: "Moderate plus double vigorous minutes per day. The WHO suggests 150 a week.",
  },
  calories: {
    label: "Active calories", sql: "d.cal_active", fmt: { unit: "kcal" }, better: null,
    accumulates: true, bar: true, about: "Calories burned above resting.",
  },
  floors: {
    label: "Floors climbed", sql: "d.floors", fmt: {}, better: "up", accumulates: true, bar: true,
    about: "Floors gained per day.",
  },
  vo2max: {
    label: "VO2 max", sql: "d.vo2max_run", fmt: { digits: 1 }, better: "up", sparse: true,
    about: "Garmin's running estimate. It only updates on days you run outdoors.",
  },
  weight: {
    label: "Weight", sql: "d.weight_kg", fmt: { unit: "kg", digits: 1 }, better: null, sparse: true,
    us: { scale: 2.20462, fmt: { unit: "lb", digits: 1 } },
    about: "Only the days you logged one.",
  },
});

export type MetricKey = keyof typeof METRICS;

export const metricFmt = (key: MetricKey, units: Units): Fmt => {
  const metric: Metric = METRICS[key];
  return units === "us" && metric.us ? metric.us.fmt : metric.fmt;
};

export const metricScale = (key: MetricKey, units: Units): number => {
  const metric: Metric = METRICS[key];
  return units === "us" && metric.us ? metric.us.scale : 1;
};

/** Fixed colors: a sport keeps its color whichever filter is on. */
export const SPORTS: Record<string, { label: string; color: string }> = {
  run: { label: "Run", color: "var(--color-blue)" },
  hike: { label: "Hike", color: "var(--color-aqua)" },
  ski: { label: "Ski", color: "var(--color-orange)" },
  ride: { label: "Ride", color: "var(--color-gray)" },
  swim: { label: "Swim", color: "var(--color-gray)" },
  walk: { label: "Walk", color: "var(--color-gray)" },
  strength: { label: "Strength", color: "var(--color-gray)" },
  other: { label: "Other", color: "var(--color-gray)" },
};

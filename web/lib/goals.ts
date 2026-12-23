import { number, stopwatch, type Units } from "./format";

/** Values are stored in seconds, kilograms, meters or bpm, and shown in the user's units. */
export const GOALS = {
  "5k": { label: "5 km time", kind: "time", better: "down", step: 60, now: "Best in the last 90 days" },
  "10k": { label: "10 km time", kind: "time", better: "down", step: 120, now: "Best in the last 90 days" },
  half: { label: "Half marathon time", kind: "time", better: "down", step: 300, now: "Best in the last 90 days" },
  weight: { label: "Weight", kind: "weight", better: "down", step: 5, now: "Latest weigh-in" },
  vo2max: { label: "VO2 max", kind: "number", better: "up", step: 1, now: "Latest estimate" },
  rhr: { label: "Resting heart rate", kind: "bpm", better: "down", step: 1, now: "Average of the last 28 days" },
  weekly: { label: "Weekly running distance", kind: "distance", better: "up", step: 5, now: "Average of the last 4 weeks" },
} as const;

export type GoalKey = keyof typeof GOALS;
export type Goal = { key: GoalKey; target: number; start: number; startDate: string };
type Kind = (typeof GOALS)[GoalKey]["kind"];

const scale = (kind: Kind, units: Units) =>
  kind === "weight" ? (units === "us" ? 2.20462 : 1) : kind === "distance" ? 1 / (units === "us" ? 1609.344 : 1000) : 1;
const suffix = (kind: Kind, units: Units) =>
  ({ time: "", weight: units === "us" ? " lb" : " kg", number: "", bpm: " bpm", distance: units === "us" ? " mi" : " km" })[kind];

export const toShown = (key: GoalKey, value: number, units: Units) => value * scale(GOALS[key].kind, units);

export function goalText(key: GoalKey, value: number | null, units: Units): string {
  if (value == null) return "–";
  const { kind } = GOALS[key];
  if (kind === "time") return stopwatch(value);
  const digits = kind === "bpm" ? 0 : 1;
  return number(toShown(key, value, units), digits) + suffix(kind, units);
}

/** What the user typed -> stored value, or null if it isn't one. */
export function parseGoal(key: GoalKey, text: string, units: Units): number | null {
  const { kind } = GOALS[key];
  const clean = text.trim();
  if (kind === "time") {
    if (!/^\d{1,3}(:[0-5]\d){1,2}$/.test(clean)) return null;
    return clean.split(":").reduce((sum, part) => sum * 60 + Number(part), 0) || null;
  }
  const value = Number(clean.replace(/[^\d.]+$/, ""));
  return clean && Number.isFinite(value) && value > 0 ? value / scale(kind, units) : null;
}

export function progress(goal: Goal, now: number | null): number | null {
  if (now == null) return null;
  const [gap, moved] = [goal.target - goal.start, now - goal.start];
  if (gap === 0) return 1;
  return Math.max(0, Math.min(1, moved / gap));
}

export const reached = (goal: Goal, now: number | null) =>
  now != null && (GOALS[goal.key].better === "down" ? now <= goal.target : now >= goal.target);

/** The next round number that is at least a little way off, in stored units. */
export function milestone(goal: Goal, now: number | null, units: Units): number | null {
  if (now == null || reached(goal, now)) return null;
  const { step, better, kind } = GOALS[goal.key];
  const exact = toShown(goal.key, now, units);
  const shown = kind === "bpm" ? Math.round(exact) : exact; // as displayed, so the next step looks like one
  const target = toShown(goal.key, goal.target, units);
  const next = better === "down" ? Math.max(target, Math.floor(shown / step - 0.25) * step) : Math.min(target, Math.ceil(shown / step + 0.25) * step);
  return next / scale(kind, units);
}


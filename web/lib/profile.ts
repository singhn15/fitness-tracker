import "server-only";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DB_PATH } from "./db";
import type { Goal } from "./goals";
import type { Note } from "./notes";
import type { PlanSettings } from "./plan";

/** The user's own choices. Kept apart from the database, which only Python writes. */
export type Profile = {
  maxHr?: number; restingHr?: number; goals: Goal[]; plan: PlanSettings | null;
  /** Weigh-ins entered here rather than in Garmin, whose API is read-only. */
  weights: { date: string; kg: number }[];
  /** Tags and comments by date. */
  notes: Record<string, Note>;
  /** Whether the app may send an approximate location to the air quality service. */
  airQuality: boolean;
};

const FILE = path.join(path.dirname(DB_PATH), "profile.json");

export function readProfile(): Profile {
  const saved = existsSync(/* turbopackIgnore: true */ FILE) ? JSON.parse(readFileSync(/* turbopackIgnore: true */ FILE, "utf8")) : {};
  return { goals: [], plan: null, weights: [], notes: {}, airQuality: false, ...saved };
}

/** Written beside the original, then swapped in, so a crash can't leave half a file. */
export function updateProfile(change: (profile: Profile) => Profile): void {
  const next = JSON.stringify(change(readProfile()), null, 2);
  writeFileSync(/* turbopackIgnore: true */ `${FILE}.tmp`, next, { mode: 0o600 });
  renameSync(`${FILE}.tmp`, FILE);
}

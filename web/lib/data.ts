import "server-only";
import { all, one } from "./db";
import { addDays, localToday } from "./dates";
import type { Units } from "./format";
import { METRICS, metricScale, type Metric, type MetricKey } from "./metrics";
import type { Point } from "./series";

export function units(): Units {
  const row = one<{ system: string | null }>(
    "SELECT json_extract(payload, '$.measurementSystem') AS system FROM raw WHERE endpoint = 'settings'",
  );
  return row?.system?.startsWith("statute") ? "us" : "metric";
}

export const bounds = () =>
  one<{ first: string; last: string }>("SELECT min(date) AS first, max(date) AS last FROM daily")!;

export type SyncState = { finished_at: string; ok: boolean; error: string | null };

export function syncState(): SyncState | null {
  const last = one<{ status: string; finished_at: string; error: string | null }>(
    "SELECT status, finished_at, error FROM sync_runs WHERE status != 'running' ORDER BY id DESC LIMIT 1",
  );
  const good = one<{ finished_at: string }>(
    "SELECT finished_at FROM sync_runs WHERE status = 'ok' ORDER BY id DESC LIMIT 1",
  );
  if (!last || !good) return null;
  return { finished_at: `${good.finished_at.replace(" ", "T")}Z`, ok: last.status === "ok", error: last.error };
}

export function metricPoints(key: MetricKey, from: string, to: string, system: Units): Point[] {
  const metric: Metric = METRICS[key];
  const last = metric.accumulates && to >= localToday() ? addDays(localToday(), -1) : to;
  const scale = metricScale(key, system);
  return all<Point>(
    `SELECT d.date, (${metric.sql}) * ? AS value FROM daily d LEFT JOIN derived v USING (date)
     WHERE d.date BETWEEN ? AND ? ORDER BY d.date`,
    scale, from, last,
  );
}

export type Day = {
  date: string; steps: number | null; step_goal: number | null; floors: number | null;
  cal_active: number | null; cal_total: number | null; rhr: number | null; stress_avg: number | null;
  stress_rest_s: number | null; stress_low_s: number | null; stress_medium_s: number | null;
  stress_high_s: number | null; bb_min: number | null; bb_max: number | null; bb_latest: number | null;
  sleep_s: number | null; nap_s: number | null; deep_s: number | null; light_s: number | null;
  rem_s: number | null; awake_s: number | null; sleep_score: number | null;
  sleep_need_min: number | null; bed_min: number | null; wake_min: number | null;
  hrv: number | null; hrv_low: number | null; hrv_high: number | null; hrv_status: string | null;
  load: number | null; fitness: number | null; fatigue: number | null; form: number | null;
  load_ratio: number | null; readiness: number | null; r_hrv: number | null; r_sleep: number | null;
  r_rhr: number | null; r_load: number | null; hrv_base: number | null; rhr_base: number | null;
  sleep_debt_h: number | null; moderate_min: number | null; vigorous_min: number | null;
};

/** `derived` covers every calendar day, `daily` only days Garmin has, so start from `derived`. */
const DAY_SQL = "SELECT d.*, v.* FROM derived v LEFT JOIN daily d USING (date)";

export const day = (date: string) => one<Day>(`${DAY_SQL} WHERE v.date = ?`, date);
export const days = (from: string, to: string) =>
  all<Day>(`${DAY_SQL} WHERE v.date BETWEEN ? AND ? ORDER BY v.date`, from, to);

export type Activity = {
  id: number; date: string; start_local: string; name: string | null; type: string; sport: string;
  location: string | null; distance_m: number | null; duration_s: number; moving_s: number | null;
  elevation_m: number | null; calories: number | null; avg_hr: number | null; max_hr: number | null;
  avg_speed: number | null; avg_power: number | null; norm_power: number | null;
  avg_cadence: number | null; load: number | null; te_aerobic: number | null;
  te_anaerobic: number | null; te_label: string | null; bb_impact: number | null;
  z1_s: number | null; z2_s: number | null; z3_s: number | null; z4_s: number | null; z5_s: number | null;
};

export const activities = (from: string, to: string) =>
  all<Activity>("SELECT * FROM activities WHERE date BETWEEN ? AND ? ORDER BY start_local DESC", from, to);

export const activity = (id: number) => one<Activity>("SELECT * FROM activities WHERE id = ?", id);

export type Insight = {
  id: string; tone: "alert" | "watch" | "good"; title: string; detail: string; action: string | null;
};
export const insights = () => all<Insight>("SELECT * FROM insights ORDER BY rank");

export type PersonalRecord = {
  kind: string; label: string; value: number; unit: "s" | "m" | "elev" | "load";
  activity_id: number; date: string; previous: number | null;
};
export const records = () => all<PersonalRecord>("SELECT * FROM records ORDER BY rowid");

export function payload<T>(endpoint: string): T | null {
  const row = one<{ payload: string }>("SELECT payload FROM raw WHERE endpoint = ? AND key = 'latest'", endpoint);
  return row ? (JSON.parse(row.payload) as T) : null;
}

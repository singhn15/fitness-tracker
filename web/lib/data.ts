import "server-only";
import { all, one } from "./db";
import { addDays, localToday } from "./dates";
import type { Units } from "./format";
import type { GoalKey } from "./goals";
import type { Effect } from "./notes";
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

export const fitnessPeak = () =>
  one<{ date: string; fitness: number }>("SELECT date, fitness FROM derived ORDER BY fitness DESC LIMIT 1");

export type Activity = {
  id: number; date: string; start_local: string; name: string | null; type: string; sport: string;
  location: string | null; distance_m: number | null; duration_s: number; moving_s: number | null;
  elevation_m: number | null; calories: number | null; avg_hr: number | null; max_hr: number | null;
  avg_speed: number | null; avg_power: number | null; norm_power: number | null;
  avg_cadence: number | null; load: number | null; te_aerobic: number | null;
  te_anaerobic: number | null; te_label: string | null; bb_impact: number | null;
  z1_s: number | null; z2_s: number | null; z3_s: number | null; z4_s: number | null; z5_s: number | null;
  stride_m: number | null; contact_ms: number | null; oscillation_cm: number | null; vertical_ratio: number | null;
  /** Relative effort: minutes in each heart rate zone times the zone number. */
  effort: number | null;
  /** The rest are for outdoor runs only, adjusted for hills. */
  per_beat_m: number | null; flat_speed: number | null; reference_speed: number | null; drift: number | null;
  route_id: number | null;
};

export const activities = (from: string, to: string) =>
  all<Activity>("SELECT * FROM activities WHERE date BETWEEN ? AND ? ORDER BY start_local DESC", from, to);

export const activity = (id: number) => one<Activity>("SELECT * FROM activities WHERE id = ?", id);

export type Insight = {
  id: string; tone: "alert" | "watch" | "good"; title: string; detail: string; action: string | null;
};
export const insights = () => all<Insight>("SELECT * FROM insights ORDER BY rank");

export type PersonalRecord = {
  kind: string; rank: number; label: string; value: number; unit: "s" | "m" | "elev" | "effort";
  activity_id: number; date: string; name: string | null;
};
export const records = () => all<PersonalRecord>(
  "SELECT r.*, a.name FROM records r JOIN activities a ON a.id = r.activity_id ORDER BY r.rowid",
);

export type EffortDistance = "1k" | "mile" | "5k" | "10k" | "half";
export const efforts = (distance: EffortDistance) =>
  all<{ activity_id: number; date: string; seconds: number }>(
    "SELECT * FROM efforts WHERE distance = ? ORDER BY date", distance);

/** Lowest heart rate of zones 1 to 5. */
export const zoneFloors = () => all<{ floor: number }>("SELECT floor FROM zones ORDER BY zone").map((z) => z.floor);

export function goalNow(key: GoalKey, today: string): { value: number | null; date: string | null } {
  const best = (distance: string) =>
    one<{ value: number; date: string }>(
      "SELECT seconds AS value, date FROM efforts WHERE distance = ? AND date > ? ORDER BY seconds LIMIT 1", distance, addDays(today, -90));
  const latest = (column: "weight_kg" | "vo2max_run") =>
    one<{ value: number; date: string }>(`SELECT ${column} AS value, date FROM daily WHERE ${column} IS NOT NULL ORDER BY date DESC LIMIT 1`);
  const found = key === "weight" ? latest("weight_kg") : key === "vo2max" ? latest("vo2max_run")
    : key === "rhr" ? one<{ value: number | null; date: null }>("SELECT avg(rhr) AS value, NULL AS date FROM daily WHERE date > ?", addDays(today, -28))
      : key === "weekly" ? one<{ value: number | null; date: null }>("SELECT coalesce(sum(distance_m), 0) / 4 AS value, NULL AS date FROM activities WHERE sport = 'run' AND date > ?", addDays(today, -28))
        : best(key);
  return found ?? { value: null, date: null };
}

/** The past year by month, in stored units. */
export function goalHistory(key: GoalKey, today: string): { date: string; value: number | null }[] {
  const from = `${addDays(today, -365).slice(0, 7)}-01`;
  const month = "substr(date, 1, 7) || '-01'";
  if (key === "weight") return all("SELECT date, weight_kg AS value FROM daily WHERE weight_kg IS NOT NULL AND date >= ? ORDER BY date", from);
  if (key === "vo2max" || key === "rhr")
    return all(`SELECT ${month} AS date, avg(${key === "rhr" ? "rhr" : "vo2max_run"}) AS value FROM daily WHERE date >= ? GROUP BY 1`, from);
  if (key === "weekly")
    return all(`SELECT ${month} AS date, sum(distance_m) * 7.0 / min(30.4, julianday(?) - julianday(${month}) + 1) AS value FROM activities WHERE sport = 'run' AND date >= ? GROUP BY 1`, today, from);
  return all(`SELECT ${month} AS date, min(seconds) AS value FROM efforts WHERE distance = ? AND date >= ? GROUP BY 1`, key, from);
}

/** Meters per second you typically hold at an easy heart rate, from recent outdoor runs. */
export function easySpeed(today: string): number {
  const row = one<{ speed: number | null }>(
    "SELECT avg(reference_speed) AS speed FROM (SELECT reference_speed FROM activities WHERE reference_speed IS NOT NULL AND date > ? ORDER BY date DESC LIMIT 8)", addDays(today, -120));
  return row?.speed ?? 2.2;
}

export const planActivities = (from: string) =>
  all<{ id: number; date: string; run: number; strength: number; meters: number | null; seconds: number; fiveK: number | null }>(
    `SELECT a.id, a.date, a.sport = 'run' AS run, a.sport = 'strength' AS strength, a.distance_m AS meters, a.duration_s AS seconds,
       e.seconds AS fiveK FROM activities a LEFT JOIN efforts e ON e.activity_id = a.id AND e.distance = '5k' WHERE a.date >= ?`, from)
    .map((a) => ({ ...a, run: !!a.run, strength: !!a.strength, meters: a.meters ?? 0 }));

export type Route = {
  id: number; sport: string; name: string | null; times: number; distance_m: number;
  first_date: string; last_date: string;
};
export const routes = () => all<Route>("SELECT * FROM routes ORDER BY last_date DESC");
export const route = (id: number) => one<Route>("SELECT * FROM routes WHERE id = ?", id);
export const onRoute = (id: number) =>
  all<Activity>("SELECT * FROM activities WHERE route_id = ? ORDER BY start_local DESC", id);

/** [latitude, longitude] points along an activity, or none if it had no GPS. */
export function path(activityId: number): [number, number][] {
  const row = one<{ path: string | null }>("SELECT json_extract(summary, '$.route') AS path FROM tracks WHERE id = ?", activityId);
  return row?.path ? JSON.parse(row.path) : [];
}

export const noteEffects = () => all<Effect>("SELECT * FROM note_effects ORDER BY tag, clear DESC, metric");

export function payload<T>(endpoint: string): T | null {
  const row = one<{ payload: string }>("SELECT payload FROM raw WHERE endpoint = ? AND key = 'latest'", endpoint);
  return row ? (JSON.parse(row.payload) as T) : null;
}

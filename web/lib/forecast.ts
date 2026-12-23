import "server-only";
import { aqiFromPm25, type Hour } from "./air";
import { one } from "./db";
import { readProfile } from "./profile";

export type Forecast = { hours: Hour[]; place: string | null; asOf: string; now: { date: string; hour: number } };

const FRESH_MS = 30 * 60_000;
let pending: Promise<void> | null = null;
let cached: { key: string; at: number; hours: Hour[]; offset: number } | null = null;

type Reply = { utc_offset_seconds: number; hourly: { time: string[]; pm2_5: (number | null)[]; us_aqi_ozone: (number | null)[] } };

/**
 * Air quality around the most recent GPS activity, from Open-Meteo.
 *
 * This is the only thing the web app sends anywhere, and only when the user has turned it on. The
 * position is rounded to 0.1 degree, about 10 km, so it gives away a city and not a street.
 */
export async function airForecast(): Promise<Forecast | null> {
  if (!readProfile().airQuality) return null;
  const last = one<{ date: string; location: string | null; lat: number; lng: number }>(
    `SELECT a.date, a.location, json_extract(t.summary, '$.route[0][0]') AS lat, json_extract(t.summary, '$.route[0][1]') AS lng
     FROM activities a JOIN tracks t ON t.id = a.id
     WHERE json_extract(t.summary, '$.route[0][0]') IS NOT NULL ORDER BY a.start_local DESC LIMIT 1`);
  if (!last) return null;
  const query = new URLSearchParams({
    latitude: last.lat.toFixed(1), longitude: last.lng.toFixed(1), hourly: "pm2_5,us_aqi_ozone", timezone: "auto", forecast_days: "7",
  });
  const key = String(query);
  if (!cached || cached.key !== key || Date.now() - cached.at > FRESH_MS) {
    try {
      // Every planned run asks for this at once, so they share one request.
      pending ??= load(key).finally(() => { pending = null; });
      await pending;
    } catch {
      // An old forecast still beats none for a few hours.
      if (!cached || cached.key !== key || Date.now() - cached.at > 6 * 3_600_000) return null;
    }
  }
  if (!cached) return null;
  const there = new Date(Date.now() + cached.offset * 1000).toISOString();
  return { hours: cached.hours, place: last.location, asOf: last.date, now: { date: there.slice(0, 10), hour: Number(there.slice(11, 13)) } };
}

async function load(key: string): Promise<void> {
  const reply = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${key}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
  const { hourly, utc_offset_seconds: offset } = (await reply.json()) as Reply;
  const hours = hourly.time.flatMap((time, i): Hour[] => {
    const [pm, ozone] = [hourly.pm2_5[i], hourly.us_aqi_ozone[i]];
    return pm == null ? [] : [{ date: time.slice(0, 10), hour: Number(time.slice(11, 13)), aqi: Math.max(aqiFromPm25(pm), ozone ?? 0) }];
  });
  cached = { key, at: Date.now(), hours, offset };
}

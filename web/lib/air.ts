import { addDays } from "./dates";

export type Hour = { date: string; hour: number; aqi: number };
export type Window = { from: number; to: number; aqi: number };

// US EPA breakpoints for PM2.5 (2024): [concentration, index] at the top of each step.
const PM25: [number, number][] = [[0, 0], [9, 50], [35.4, 100], [55.4, 150], [125.4, 200], [225.4, 300], [325.4, 500]];

/**
 * AQI for one hour's PM2.5. The official index averages a whole day, which hides the difference
 * between a clean noon and a smoky evening.
 */
export function aqiFromPm25(value: number): number {
  const i = PM25.findIndex(([top]) => value <= top);
  if (i === 0) return 0;
  if (i === -1) return 500;
  const [[c0, a0], [c1, a1]] = [PM25[i - 1], PM25[i]];
  return Math.round(a0 + ((value - c0) / (c1 - c0)) * (a1 - a0));
}

const LEVELS = [
  { max: 50, label: "Good", color: "var(--color-good)", advice: "Run as planned." },
  { max: 100, label: "Moderate", color: "var(--color-good)", advice: "Fine to run as planned." },
  { max: 150, label: "Poor", color: "var(--color-warn)", advice: "Keep it short and easy, or go indoors." },
  { max: 200, label: "Unhealthy", color: "var(--color-bad)", advice: "Go indoors or rest." },
  { max: Infinity, label: "Very unhealthy", color: "var(--color-bad)", advice: "Go indoors or rest." },
];
export const airLevel = (aqi: number) => LEVELS.find((l) => aqi <= l.max)!;

/** Hours people would plausibly run in; `to` is when the last run must be over. */
const DAY = { from: 6, to: 20 };

/** The cleanest stretch of a day long enough for a run, ignoring hours already gone. */
export function cleanest(hours: Hour[], date: string, minutes: number, now?: { date: string; hour: number }): Window | null {
  const length = Math.max(1, Math.ceil(minutes / 60));
  const from = now && now.date === date ? Math.max(DAY.from, now.hour) : DAY.from;
  const by = new Map(hours.filter((h) => h.date === date).map((h) => [h.hour, h.aqi]));
  let best: Window | null = null;
  for (let start = from; start + length <= DAY.to; start++) {
    const values = Array.from({ length }, (_, i) => by.get(start + i));
    if (values.some((v) => v === undefined)) continue;
    const aqi = Math.round((values as number[]).reduce((a, b) => a + b, 0) / length);
    if (!best || aqi < best.aqi) best = { from: start, to: start + length, aqi };
  }
  return best;
}

export function worst(hours: Hour[], date: string): Hour | null {
  return hours.filter((h) => h.date === date && h.hour >= DAY.from && h.hour < DAY.to + 2)
    .reduce<Hour | null>((a, h) => (!a || h.aqi > a.aqi ? h : a), null);
}

export const forecastDays = (today: string, count: number) => Array.from({ length: count }, (_, i) => addDays(today, i));

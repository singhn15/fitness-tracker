export type Units = "us" | "metric";

/** A serializable description of how to print a number, safe to pass to client components. */
export type Fmt = { unit?: string; digits?: number; style?: "number" | "clock" | "hours" | "pace" };

const pad = (n: number) => String(n).padStart(2, "0");

/** Minutes relative to midnight -> 11:30 PM */
export function clock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const hour = Math.floor(m / 60);
  return `${hour % 12 || 12}:${pad(m % 60)} ${hour < 12 ? "AM" : "PM"}`;
}

/** 7.5 -> 7h 30m */
export function hours(value: number): string {
  const total = Math.round(Math.abs(value) * 60);
  const h = Math.floor(total / 60);
  const text = h ? `${h}h ${pad(total % 60)}m` : `${total}m`;
  return value < 0 && total ? `-${text}` : text;
}

/** Seconds -> 1:02:03 or 4:52 */
export function stopwatch(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const rest = `${h ? pad(Math.floor((s % 3600) / 60)) : Math.floor(s / 60)}:${pad(s % 60)}`;
  return h ? `${h}:${rest}` : rest;
}

export function number(value: number, digits = 0): string {
  const text = value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return text === "-0" ? "0" : text;
}

export function show(value: number | null | undefined, fmt: Fmt = {}, withUnit = true): string {
  if (value == null) return "–";
  if (fmt.style === "clock") return clock(value);
  if (fmt.style === "hours") return hours(value);
  const text = fmt.style === "pace" ? stopwatch(value) : number(value, fmt.digits);
  return withUnit && fmt.unit ? `${text}${fmt.unit === "%" ? "" : " "}${fmt.unit}` : text;
}

const METERS = { us: 1609.344, metric: 1000 };

export const distanceUnit = (units: Units) => (units === "us" ? "mi" : "km");
export const toDistance = (meters: number, units: Units) => meters / METERS[units];
export const distance = (meters: number | null, units: Units, digits = 1) =>
  meters == null ? "–" : `${number(toDistance(meters, units), digits)} ${distanceUnit(units)}`;

export const elevation = (meters: number | null, units: Units) =>
  meters == null
    ? "–"
    : units === "us"
      ? `${number(meters * 3.28084)} ft`
      : `${number(meters)} m`;

/** Seconds per mile or km */
export const paceSeconds = (metersPerSecond: number, units: Units) => METERS[units] / metersPerSecond;

/** Pace for running and hiking, per-100 for swimming, speed for the rest. */
export function speedText(sport: string, metersPerSecond: number | null, units: Units): string {
  if (!metersPerSecond) return "–";
  if (sport === "swim") return `${stopwatch(100 / metersPerSecond)} /100 m`;
  if (["run", "walk", "hike"].includes(sport))
    return `${stopwatch(paceSeconds(metersPerSecond, units))} /${distanceUnit(units)}`;
  const perHour = (metersPerSecond * 3600) / METERS[units];
  return `${number(perHour, 1)} ${units === "us" ? "mph" : "km/h"}`;
}

export const titleCase = (key: string) =>
  key
    .replace(/_(ws|v\d+)$/, "")
    .toLowerCase()
    .split("_")
    .map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1)))
    .join(" ")
    .replace(/vo2max/i, "VO2 max");

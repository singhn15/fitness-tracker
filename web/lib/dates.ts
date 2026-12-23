const DAY_MS = 86_400_000;

const utc = (date: string) => new Date(`${date}T00:00:00Z`);

export function addDays(date: string, days: number): string {
  return new Date(utc(date).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / DAY_MS);
}

/** Today on this machine's clock. */
export function localToday(): string {
  return new Date().toLocaleDateString("en-CA");
}

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
  return addDays(date, -((utc(date).getUTCDay() + 6) % 7));
}

export function weekday(date: string): number {
  return (utc(date).getUTCDay() + 6) % 7;
}

export function eachDay(from: string, to: string): string[] {
  return Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));
}

const STYLES = {
  short: { month: "short", day: "numeric" },
  medium: { month: "short", day: "numeric", year: "numeric" },
  long: { weekday: "long", month: "long", day: "numeric" },
  month: { month: "short", year: "2-digit" },
  fullMonth: { month: "long", year: "numeric" },
  weekday: { weekday: "short" },
} as const;

export function showDate(date: string, style: keyof typeof STYLES = "medium"): string {
  return utc(date).toLocaleDateString("en-US", { ...STYLES[style], timeZone: "UTC" });
}

export const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(utc(value).getTime());

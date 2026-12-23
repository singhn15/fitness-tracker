import { clock, hours, number, stopwatch, type Fmt } from "./format";

const STEPS: Record<string, number[]> = {
  hours: [0.25, 0.5, 1, 2, 3, 5, 10, 20, 50],
  clock: [30, 60, 120, 180, 240, 360],
  pace: [5, 10, 15, 30, 60, 120, 300, 600],
};

/** Round tick values covering low..high, at most `most` of them, in steps natural to the unit. */
export function niceTicks(low: number, high: number, fmt: Fmt = {}, most = 6): number[] {
  if (low === high) {
    const pad = Math.abs(low) * 0.05 || 1;
    low -= pad;
    high += pad;
  }
  const power = 10 ** Math.floor(Math.log10((high - low) / most));
  const candidates = [...(STEPS[fmt.style ?? ""] ?? []), ...[1, 2, 5, 10, 20, 50].map((n) => n * power)];
  const count = (step: number) => Math.ceil(high / step - 1e-9) - Math.floor(low / step + 1e-9) + 1;
  const step = candidates.find((s) => count(s) <= most) ?? candidates[candidates.length - 1];
  const first = Math.floor(low / step + 1e-9);
  return Array.from({ length: count(step) }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

/** Short tick text: no units, and nothing long enough to wrap. */
export function tickText(value: number, fmt: Fmt, ticks: number[]): string {
  if (fmt.style === "clock") return clock(value).replace(":00", "");
  if (fmt.style === "hours") return Number.isInteger(value) ? `${value}h` : hours(value);
  if (fmt.style === "pace") return stopwatch(value);
  if (ticks.some((t) => Math.abs(t) >= 10_000)) return value.toLocaleString("en-US", { notation: "compact" });
  const digits = Math.max(...ticks.map((t) => (String(t).split(".")[1] ?? "").length));
  return number(value, digits);
}

import { addDays, weekStart } from "./dates";
import { clock, type Fmt, hours } from "./format";
import type { Note } from "./notes";
import { ENOUGH, isOver, type Week } from "./plan";
import { mean } from "./series";

export type ReviewDay = {
  date: string; sleep_s: number | null; sleep_need_min: number | null; bed_min: number | null; hrv: number | null;
  rhr: number | null; steps: number | null;
};
export type ReviewActivity = {
  date: string; sport: string; distance_m: number | null; duration_s: number; effort: number | null;
  z1_s: number | null; z2_s: number | null; z3_s: number | null; z4_s: number | null; z5_s: number | null;
};
export type Line = {
  key: string; label: string; now: number | null; usual: number | null; better: "up" | "down" | null; fmt: Fmt;
};
export type Focus = { title: string; detail: string };
export type Review = { start: string; end: string; soFar: boolean; lines: Line[]; good: string[]; focus: Focus };

const WEEKS_BEFORE = 4;
const DEFAULT_NEED_MIN = 480;
const EASY_TARGET = 0.6; // the same line Insights draws
const sum = (values: (number | null)[]) => values.reduce<number>((a, b) => a + (b ?? 0), 0);

function easyShare(list: ReviewActivity[]): number | null {
  const cardio = list.filter((a) => (a.sport === "run" || a.sport === "ride") && a.z1_s != null);
  const total = sum(cardio.flatMap((a) => [a.z1_s, a.z2_s, a.z3_s, a.z4_s, a.z5_s]));
  return total ? sum(cardio.flatMap((a) => [a.z1_s, a.z2_s])) / total : null;
}

/** The latest week worth reviewing: this one on its last day, otherwise the one before. */
export const reviewWeek = (today: string) => (addDays(weekStart(today), 6) === today ? weekStart(today) : addDays(weekStart(today), -7));

/**
 * One week against the average of the four before it, and a single thing to work on.
 * `unitM` is a mile or a kilometer in meters.
 */
export function reviewOf({ start, today, days, activities, notes, week, next, unitM, unit }: {
  start: string; today: string; days: ReviewDay[]; activities: ReviewActivity[]; notes: Record<string, Note>;
  week?: Week; next?: Week; unitM: number; unit: string;
}): Review {
  const end = addDays(start, 6);
  const soFar = today <= end;
  const from = addDays(start, -7 * WEEKS_BEFORE);
  const inWeek = <T extends { date: string }>(list: T[]) => list.filter((d) => d.date >= start && d.date <= end);
  const before = <T extends { date: string }>(list: T[]) => list.filter((d) => d.date >= from && d.date < start);
  const [nowDays, oldDays, nowActs, oldActs] = [inWeek(days), before(days), inWeek(activities), before(activities)];

  const average = (key: "hrv" | "rhr", list: ReviewDay[]) => mean(list.map((d) => d[key]));
  const sleep = (list: ReviewDay[]) => { const s = mean(list.map((d) => d.sleep_s)); return s == null ? null : s / 3600; };
  // Today's steps are still being counted.
  const steps = (list: ReviewDay[]) => mean(list.filter((d) => d.date !== today).map((d) => d.steps));
  const ran = (list: ReviewActivity[]) => sum(list.filter((a) => a.sport === "run").map((a) => a.distance_m)) / unitM;
  // A week that isn't over can't be compared by totals.
  const total = (value: number) => (soFar ? null : value / WEEKS_BEFORE);

  const lines: Line[] = [
    { key: "running", label: "Running", now: ran(nowActs), usual: total(ran(oldActs)), better: "up", fmt: { unit, digits: 1 } },
    { key: "active", label: "Active time", now: sum(nowActs.map((a) => a.duration_s)) / 3600, usual: total(sum(oldActs.map((a) => a.duration_s)) / 3600), better: null, fmt: { style: "hours" } },
    { key: "effort", label: "Relative effort", now: sum(nowActs.map((a) => a.effort)), usual: total(sum(oldActs.map((a) => a.effort))), better: null, fmt: {} },
    { key: "easy", label: "Easy share of cardio", now: percent(easyShare(nowActs)), usual: percent(easyShare(oldActs)), better: "up", fmt: { unit: "%" } },
    { key: "sleep", label: "Sleep a night", now: sleep(nowDays), usual: sleep(oldDays), better: "up", fmt: { style: "hours" } },
    { key: "hrv", label: "HRV", now: average("hrv", nowDays), usual: average("hrv", oldDays), better: "up", fmt: { unit: "ms" } },
    { key: "rhr", label: "Resting heart rate", now: average("rhr", nowDays), usual: average("rhr", oldDays), better: "down", fmt: { unit: "bpm" } },
    { key: "steps", label: "Steps a day", now: steps(nowDays), usual: steps(oldDays), better: "up", fmt: {} },
  ];
  const line = (key: string) => lines.find((l) => l.key === key)!;

  const good: string[] = [];
  const improved = (key: string, by: number) => {
    const { now, usual, better } = line(key);
    return now != null && usual != null && (better === "down" ? usual - now : now - usual) >= by;
  };
  if (week && week.doneM >= ENOUGH * week.targetM && !isOver(week)) good.push(soFar ? "You've done enough running for the plan to move on." : "You did enough running for the plan to move on.");
  if (week?.strength.length && week.strength.every((s) => s.status === "done")) good.push("You did every strength session.");
  if (improved("sleep", 0.33)) good.push(`You slept ${hours(line("sleep").now! - line("sleep").usual!)} more a night than usual.`);
  if (improved("rhr", 1.5)) good.push(`Resting heart rate was ${Math.round(line("rhr").usual! - line("rhr").now!)} bpm lower than usual.`);
  if (improved("hrv", 4)) good.push(`HRV was ${Math.round(line("hrv").now! - line("hrv").usual!)} ms higher than usual.`);
  if (improved("easy", 10)) good.push("You kept more of your cardio easy.");

  return { start, end, soFar, lines, good, focus: chooseFocus() };

  function chooseFocus(): Focus {
    const lately = Object.entries(notes).filter(([date]) => date > addDays(end < today ? end : today, -3) && date <= end).flatMap(([, n]) => n.tags);
    const target = next ? `${Math.round((next.targetM / unitM) * 10) / 10} ${unit}` : null;
    // Health first, whatever else is going on.
    if (lately.includes("sick") || lately.includes("sore"))
      return { title: "Recover first", detail: "You noted being sick or sore at the end of the week. Start again only when you feel normal, and keep the first run short." };
    if (week && isOver(week))
      return { title: "Hold back next week", detail: `You ran well past the plan.${target ? ` Stick to ${target}, even if you feel good.` : ""}` };

    const options: Focus[] = [];
    if (!soFar && !nowActs.length && !week)
      return { title: "Get moving again", detail: "No activity was recorded. One short, easy run or walk is enough to restart." };
    const nights = nowDays.filter((d) => d.sleep_s);
    const short = mean(nights.map((d) => (d.sleep_need_min ?? DEFAULT_NEED_MIN) - d.sleep_s! / 60));
    const bed = mean(nights.map((d) => d.bed_min));
    if (nights.length >= 4 && short != null && bed != null && short >= 45) {
      const earlier = Math.min(45, short);
      options.push({ title: "Get to sleep earlier", detail: `You averaged ${hours(short / 60)} less than your estimated need. Aim to be asleep around ${clock(Math.round((bed - earlier) / 15) * 15)}, instead of ${clock(bed)}.` });
    }
    const easy = easyShare(nowActs);
    if (easy != null && easy < EASY_TARGET)
      options.push({ title: "Slow down your easy runs", detail: `Only ${Math.round(easy * 100)}% of your cardio was easy. Use walk breaks to stay in zones 1 and 2.` });
    if (!soFar && week && week.doneM < ENOUGH * week.targetM)
      options.push({ title: "Get your runs in", detail: `The plan was cut short.${target ? ` Next week is ${target}.` : ""} Pick the days now, and make them short if you have to.` });
    if (!soFar && week?.strength.length && !week.strength.some((s) => s.status === "done"))
      options.push({ title: "Fit in one strength session", detail: "None got done this week. One is worth much more than none, and it takes 20 minutes." });
    // Several weeks can share the same biggest problem, so alternate between the top two.
    const turn = Math.round(Date.parse(start) / (7 * 86_400_000)) % 2;
    return options[options.length > 1 ? turn : 0]
      ?? { title: "Keep doing what you're doing", detail: target ? `Nothing needs fixing. Next week is ${target}.` : "Nothing needs fixing." };
  }
}

const percent = (share: number | null) => (share == null ? null : share * 100);

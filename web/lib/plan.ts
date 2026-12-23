import { addDays, weekStart, weekday } from "./dates";

/** How hard a block is allowed to get. Each builds on the one before. */
export const FOCUS = {
  rebuild: { label: "Rebuild", about: "All easy running, with short relaxed sprints from week 3." },
  base: { label: "Base", about: "Easy running plus one comfortably hard session a week." },
  speed: { label: "Speed", about: "Alternates hard intervals and tempo runs, around an easy majority." },
} as const;
export type Focus = keyof typeof FOCUS;

export type PlanSettings = {
  start: string; // a Monday
  weeks: number;
  runs: 3 | 4;
  longDay: number; // 0 = Monday
  focus: Focus;
  startM: number; // weekly distance in meters
  peakM: number;
  /** End each easier week with a timed 5 km. On unless turned off. */
  checks?: boolean;
  /** Strength days start at `from`, so adding them mid-plan doesn't create missed ones. */
  strength?: { perWeek: 0 | 1 | 2; from: string };
  /** Strength days ticked off by hand, for sessions not recorded on a watch. */
  strengthDone?: string[];
  /** Changes to single days. */
  days: Record<string, DayChange>;
};
export type DayChange = "indoor" | "skip";

export type Kind = "easy" | "strides" | "long" | "tempo" | "intervals" | "check";
export type Status = "done" | "partial" | "missed" | "skipped" | "today" | "upcoming";
export type Session = {
  date: string; kind: Kind; meters: number; indoor: boolean; status: Status; activityId: number | null;
  detail: string | null;
  /** Seconds for the 5 km inside a finished check. */
  result: number | null;
};
export type StrengthDay = { date: string; status: "done" | "missed" | "today" | "upcoming"; activityId: number | null; byHand: boolean };
export type Week = {
  start: string; stage: number; easier: boolean; targetM: number; doneM: number;
  state: "past" | "current" | "future"; repeats: boolean; sessions: Session[]; strength: StrengthDay[];
};
export type Done = {
  id: number; date: string; run: boolean; strength: boolean; meters: number; seconds: number; fiveK: number | null;
};

export const ENOUGH = 0.75; // share of a week's distance that lets the plan move on
const BARELY = 0.25; // below this it steps back instead
const OVER = 1.25; // beyond this share of a week's distance, say so
const EASIER = 0.75;
const CHECK_M = 5000 + 1500; // a 5 km after a warm-up
const LONG_SHARE = { 3: 0.42, 4: 0.35 };
/** On easy run days, so rest days stay free and legs are fresh for the long run. */
const STRENGTH_OFFSETS = { 3: [-4, -2], 4: [-5, -3] };
const OFFSETS = { 3: [-4, -2, 0], 4: [-5, -3, -2, 0] }; // days before the long run

/** Weekly distances: steady growth, with every fourth week easier. */
export function ladder({ weeks, startM, peakM }: Pick<PlanSettings, "weeks" | "startM" | "peakM">): { meters: number; easier: boolean }[] {
  const isEasier = (i: number) => i % 4 === 3;
  const builds = Array.from({ length: weeks }, (_, i) => i).filter((i) => !isEasier(i)).length;
  let step = 0;
  let last = startM;
  return Array.from({ length: weeks }, (_, i) => {
    if (isEasier(i)) return { meters: last * EASIER, easier: true };
    last = startM + ((peakM - startM) * step++) / Math.max(1, builds - 1);
    return { meters: last, easier: false };
  });
}

/** The biggest growth between consecutive building weeks, as a share. */
export function steepest(plan: Pick<PlanSettings, "weeks" | "startM" | "peakM">): number {
  const builds = ladder(plan).filter((w) => !w.easier).map((w) => w.meters);
  return Math.max(0, ...builds.slice(1).map((m, i) => m / builds[i] - 1));
}

function quality(focus: Focus, stage: number, easier: boolean): { kind: Kind; detail: string | null } {
  if (easier) return { kind: "easy", detail: null };
  if (focus === "rebuild")
    return stage < 2 ? { kind: "easy", detail: null }
      : { kind: "strides", detail: `Finish with ${Math.min(6, 4 + Math.floor(stage / 4))} relaxed 20-second sprints, walking a minute between.` };
  const minutes = Math.min(25, 10 + 5 * Math.floor(stage / 3));
  if (focus === "base" || stage % 2) return { kind: "tempo", detail: `Warm up 10 minutes, ${minutes} minutes comfortably hard, then easy.` };
  return { kind: "intervals", detail: `Warm up 10 minutes, ${Math.min(6, 4 + Math.floor(stage / 4))} x 3 minutes hard with 2 minutes easy between, then easy.` };
}

/** The first check is held back a little: a few weeks of easy running is not enough for all-out. */
const checkDetail = (stage: number) =>
  `Warm up for 10 minutes, then run 5 km ${stage < 4 ? "strong but controlled, about 8 out of 10" : "as fast as you can hold evenly"}. Pick a day you feel well and the air is clean.`;

function sessionsFor(plan: PlanSettings, monday: string, stage: number, meters: number, easier: boolean, unitM: number) {
  const round = (m: number) => Math.max(1, Math.round((m / unitM) * 2) / 2) * unitM;
  const isCheck = easier && plan.checks !== false;
  const long = isCheck ? CHECK_M : meters * LONG_SHARE[plan.runs];
  const other = (meters - long) / (plan.runs - 1);
  const hard = quality(plan.focus, stage, easier);
  // Days wrap within the same Monday week, so a week's total stays in that week.
  return OFFSETS[plan.runs]
    .map((offset) => {
      const isLong = offset === 0;
      const isHard = offset === (plan.runs === 3 ? -4 : -3);
      return {
        date: addDays(monday, (plan.longDay + offset + 7) % 7),
        kind: isLong ? (isCheck ? ("check" as const) : ("long" as const)) : isHard ? hard.kind : ("easy" as const),
        detail: isLong && isCheck ? checkDetail(stage) : isHard ? hard.detail : null,
        meters: round(isLong ? long : other),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Pair each session with an activity from its week: same day first, then the nearest day. */
function pair(sessions: { date: string; indoor: boolean; skip: boolean }[], done: Done[]): (Done | null)[] {
  const left = [...done];
  const found: (Done | null)[] = sessions.map(() => null);
  const take = (i: number, options: Done[]) => {
    const best = options.sort((a, b) => b.seconds - a.seconds)[0];
    if (!best) return;
    found[i] = best;
    left.splice(left.indexOf(best), 1);
  };
  const open = (i: number) => !found[i] && !sessions[i].skip;
  sessions.forEach((s, i) => open(i) && take(i, left.filter((d) => d.date === s.date && (d.run || (s.indoor && !d.strength)))));
  for (let distance = 1; distance < 7; distance++)
    sessions.forEach((s, i) => open(i) && take(i, left.filter((d) => d.run && Math.abs(weekday(d.date) - weekday(s.date)) === distance)));
  return found;
}

/**
 * The plan as it stands today. A finished week only unlocks the next step if enough of it was done;
 * otherwise it repeats, and an almost empty week steps back. Nothing missed is ever added on later.
 */
export function buildPlan(plan: PlanSettings, activities: Done[], today: string, unitM: number, easySpeed: number): Week[] {
  const steps = ladder(plan);
  const weeks: Week[] = [];
  let stage = 0;
  let repeats = false;
  for (let monday = plan.start; stage < steps.length && weeks.length < 104; monday = addDays(monday, 7)) {
    const { meters, easier } = steps[stage];
    const end = addDays(monday, 6);
    const planned = sessionsFor(plan, monday, stage, meters, easier, unitM).map((s) => ({
      ...s, indoor: plan.days[s.date] === "indoor", skip: plan.days[s.date] === "skip",
    }));
    const done = activities.filter((a) => a.date >= monday && a.date <= end);
    const matches = pair(planned, done);
    const credit = (a: Done) => (a.run && a.meters ? a.meters : a.seconds * easySpeed);
    const sessions = planned.map(({ skip, ...s }, i): Session => {
      const match = matches[i];
      const status: Status = match
        ? credit(match) >= ENOUGH * s.meters ? "done" : "partial"
        : skip ? "skipped" : s.date === today ? "today" : s.date < today ? "missed" : "upcoming";
      return { ...s, status, activityId: match?.id ?? null, result: s.kind === "check" && match ? match.fiveK : null };
    });
    const targetM = planned.reduce((sum, s) => sum + s.meters, 0);
    const runs = done.filter((a) => a.run || matches.includes(a));
    const doneM = runs.reduce((sum, a) => sum + credit(a), 0);
    const state = end < today ? "past" : monday > today ? "future" : "current";
    weeks.push({ start: monday, stage, easier, targetM, doneM, state, repeats, sessions, strength: strengthFor(plan, monday, done, today) });
    const before = stage;
    if (state !== "past" || doneM >= ENOUGH * targetM) stage += 1;
    else if (doneM < BARELY * targetM) stage = Math.max(0, stage - 1);
    repeats = stage <= before;
  }
  return weeks;
}

function strengthFor(plan: PlanSettings, monday: string, done: Done[], today: string): StrengthDay[] {
  const { perWeek, from } = plan.strength ?? { perWeek: 0, from: "" };
  const left = done.filter((d) => d.strength);
  return STRENGTH_OFFSETS[plan.runs].slice(0, perWeek)
    .map((offset) => addDays(monday, (plan.longDay + offset + 7) % 7)).sort()
    .filter((date) => date >= from)
    .map((date): StrengthDay => {
      const byHand = !!plan.strengthDone?.includes(date);
      // Any strength workout that week counts, whichever day it was done.
      const match = byHand ? undefined : left.find((d) => d.date === date) ?? left[0];
      if (match) left.splice(left.indexOf(match), 1);
      return { date, activityId: match?.id ?? null, byHand, status: byHand || match ? "done" : date === today ? "today" : date < today ? "missed" : "upcoming" };
    });
}

export const isOver = (week: Week) => week.doneM > OVER * week.targetM;

/** Worth saying about the distance run so far this week, if anything. */
export function weekNotice(week: Week): "over" | "reached" | null {
  if (week.state !== "current") return null;
  if (isOver(week)) return "over";
  const open = week.sessions.some((s) => s.status === "today" || s.status === "upcoming");
  return week.doneM >= week.targetM && open ? "reached" : null;
}

export const nextSession = (weeks: Week[], today: string): Session | undefined =>
  weeks.flatMap((w) => w.sessions).find((s) => s.date >= today && (s.status === "today" || s.status === "upcoming"));

/** The next Monday, or today if it is one. */
export const nextMonday = (today: string) => (weekday(today) === 0 ? today : addDays(weekStart(today), 7));

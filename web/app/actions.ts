"use server";

import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { revalidatePath } from "next/cache";
import { bounds, goalNow, units } from "@/lib/data";
import { eachDay, isDate, localToday } from "@/lib/dates";
import { ROOT } from "@/lib/db";
import { GOALS, parseGoal, type GoalKey } from "@/lib/goals";
import { isTag, type Note } from "@/lib/notes";
import { FOCUS, nextMonday, steepest, type DayChange, type Focus } from "@/lib/plan";
import { updateProfile } from "@/lib/profile";

const run = promisify(execFile);

/** Runs the Python sync, which reads the API key itself. Returns an error message or null. */
export async function syncNow(): Promise<string | null> {
  try {
    await run("uv", ["run", "--project", path.join(ROOT, "ingest"), "fitness", "sync"], { timeout: 600_000 });
  } catch (error) {
    const lines = String((error as { stderr?: string }).stderr ?? "").trim().split("\n");
    return lines.at(-1) || "Sync failed. Run `uv run fitness sync` in ingest/ to see why.";
  } finally {
    revalidatePath("/", "layout");
  }
  return null;
}

export async function saveGoal(_: string | null, form: FormData): Promise<string | null> {
  const key = String(form.get("key"));
  if (!Object.hasOwn(GOALS, key)) return "Pick something to track.";
  const goal = key as GoalKey;
  const target = parseGoal(goal, String(form.get("target") ?? ""), units());
  if (target === null) return GOALS[goal].kind === "time" ? "Enter a time like 25:00." : "Enter a number.";
  const today = localToday();
  const { value } = goalNow(goal, today);
  updateProfile((p) => {
    const known = p.goals.find((g) => g.key === goal);
    return known
      ? { ...p, goals: p.goals.map((g) => (g === known ? { ...g, target } : g)) }
      : { ...p, goals: [...p.goals, { key: goal, target, start: value ?? target, startDate: today }] };
  });
  revalidatePath("/", "layout");
  return null;
}

export async function removeGoal(key: string): Promise<void> {
  updateProfile((p) => ({ ...p, goals: p.goals.filter((g) => g.key !== key) }));
  revalidatePath("/", "layout");
}

export async function savePlan(_: string | null, form: FormData): Promise<string | null> {
  const num = (name: string) => Number(form.get(name) || NaN);
  const unit = units() === "us" ? 1609.344 : 1000;
  const [weeks, runs, startM, peakM] = [num("weeks"), num("runs"), num("start") * unit, num("peak") * unit];
  const longDay = Number(form.get("longDay"));
  const focus = String(form.get("focus"));
  const perWeek = Number(form.get("strength"));
  if (!Number.isInteger(weeks) || weeks < 4 || weeks > 24) return "Choose 4 to 24 weeks.";
  if (runs !== 3 && runs !== 4) return "Choose 3 or 4 runs a week.";
  if (!Number.isInteger(longDay) || longDay < 0 || longDay > 6 || !Object.hasOwn(FOCUS, focus)) return "Check the plan's options.";
  if (!(startM >= 3 * 1000 && peakM >= startM && peakM <= 160_000)) return "The weekly distances don't look right. The last must be at least the first.";
  if (perWeek !== 0 && perWeek !== 1 && perWeek !== 2) return "Choose 0 to 2 strength sessions.";
  const growth = steepest({ weeks, startM, peakM });
  if (growth > 0.15) return `That grows by up to ${Math.round(growth * 100)}% in a week. Keep it under 15%: add weeks or lower the final distance.`;
  const start = nextMonday(localToday());
  updateProfile((p) => ({
    ...p,
    plan: {
      start, weeks, runs, longDay, focus: focus as Focus, startM, peakM, days: {},
      checks: form.get("checks") === "on", strength: { perWeek, from: start },
    },
  }));
  revalidatePath("/", "layout");
  return null;
}

export async function changeDay(date: string, change: DayChange | null): Promise<void> {
  if (!isDate(date) || (change !== null && change !== "indoor" && change !== "skip")) return;
  updateProfile((p) => {
    if (!p.plan) return p;
    const days = { ...p.plan.days };
    if (change) days[date] = change;
    else delete days[date];
    return { ...p, plan: { ...p.plan, days } };
  });
  revalidatePath("/", "layout");
}

export async function setStrengthDone(date: string, done: boolean): Promise<void> {
  if (!isDate(date)) return;
  updateProfile((p) => {
    if (!p.plan) return p;
    const others = (p.plan.strengthDone ?? []).filter((d) => d !== date);
    return { ...p, plan: { ...p.plan, strengthDone: done === true ? [...others, date] : others } };
  });
  revalidatePath("/", "layout");
}

const inHistory = (date: string) => isDate(date) && date <= localToday() && date >= bounds().first;

export async function saveNote(date: string, tags: string[], text: string): Promise<string | null> {
  if (!inHistory(date) || !Array.isArray(tags) || typeof text !== "string") return "That day can't be edited.";
  const note: Note = { tags: [...new Set(tags.filter(isTag))], ...(text.trim() ? { text: text.trim().slice(0, 200) } : {}) };
  updateProfile((p) => {
    const notes = { ...p.notes };
    if (note.tags.length || note.text) notes[date] = note;
    else delete notes[date];
    return { ...p, notes };
  });
  return rebuild();
}

export async function tagDays(_: string | null, form: FormData): Promise<string | null> {
  const [tag, from, to] = ["tag", "from", "to"].map((k) => String(form.get(k)));
  if (!isTag(tag) || !inHistory(from) || !inHistory(to) || from > to) return "Check the dates: they must be in order and not in the future.";
  updateProfile((p) => {
    const notes = { ...p.notes };
    for (const day of eachDay(from, to)) {
      const known = notes[day] ?? { tags: [] };
      if (!known.tags.includes(tag)) notes[day] = { ...known, tags: [...known.tags, tag] };
    }
    return { ...p, notes };
  });
  return rebuild();
}

export async function saveHeartRate(_: string | null, form: FormData): Promise<string | null> {
  const [maxHr, restingHr] = [Number(form.get("maxHr")), Number(form.get("restingHr"))];
  if (!Number.isInteger(maxHr) || maxHr < 140 || maxHr > 225) return "Maximum should be between 140 and 225.";
  if (!Number.isInteger(restingHr) || restingHr < 30 || restingHr > 100) return "Resting should be between 30 and 100.";
  updateProfile((p) => ({ ...p, maxHr, restingHr }));
  return rebuild();
}

export async function logWeight(_: string | null, form: FormData): Promise<string | null> {
  const date = String(form.get("date"));
  const kg = Number(form.get("weight")) / (units() === "us" ? 2.20462 : 1);
  if (!isDate(date) || date > localToday() || date < bounds().first) return "Choose a date up to today.";
  if (!(kg >= 30 && kg <= 300)) return "That weight doesn't look right.";
  updateProfile((p) => ({ ...p, weights: [...p.weights.filter((w) => w.date !== date), { date, kg }].sort((a, b) => a.date.localeCompare(b.date)) }));
  return rebuild();
}

export async function removeWeight(date: string): Promise<void> {
  updateProfile((p) => ({ ...p, weights: p.weights.filter((w) => w.date !== date) }));
  await rebuild();
}

export async function setAirQuality(on: boolean): Promise<void> {
  updateProfile((p) => ({ ...p, airQuality: on === true }));
  revalidatePath("/", "layout");
}

/** Recompute everything that depends on the profile. Returns an error message or null. */
async function rebuild(): Promise<string | null> {
  try {
    await run("uv", ["run", "--project", path.join(ROOT, "ingest"), "fitness", "rebuild"], { timeout: 300_000 });
  } catch {
    return "Saved, but the numbers could not be recalculated. They will be on the next sync.";
  } finally {
    revalidatePath("/", "layout");
  }
  return null;
}

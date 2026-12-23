import { describe, expect, it } from "vitest";
import { addDays, weekday } from "./dates";
import { goalText, milestone, parseGoal, progress } from "./goals";
import { buildPlan, ladder, nextMonday, nextSession, steepest, weekNotice, type Done, type PlanSettings } from "./plan";

const MILE = 1609.344;
const plan: PlanSettings = {
  start: "2026-01-05", weeks: 12, runs: 3, longDay: 5, focus: "rebuild", startM: 7 * MILE, peakM: 12 * MILE, days: {},
};
const run = (date: string, miles: number, id = Number(date.replaceAll("-", ""))): Done =>
  ({ id, date, run: true, strength: false, meters: miles * MILE, seconds: miles * 720, fiveK: null });
const build = (activities: Done[], today: string, change: Partial<PlanSettings> = {}) =>
  buildPlan({ ...plan, ...change }, activities, today, MILE, MILE / 720);
const fullWeek = (monday: string) => [run(addDays(monday, 1), 2), run(addDays(monday, 3), 2), run(addDays(monday, 5), 3)];

describe("weekly distances", () => {
  it("grows to the peak, eases every fourth week and never leaps", () => {
    const steps = ladder(plan);
    expect(Math.max(...steps.map((s) => s.meters)) / MILE).toBeCloseTo(12);
    expect(steps.map((s) => s.easier).filter(Boolean)).toHaveLength(3);
    expect(steepest(plan)).toBeLessThan(0.1);
  });
});

describe("plan", () => {
  it("puts sessions on separate days inside each week", () => {
    for (const runs of [3, 4] as const) for (let longDay = 0; longDay < 7; longDay++) {
      const [week] = build([], "2026-01-01", { runs, longDay });
      expect(new Set(week.sessions.map((s) => s.date)).size).toBe(runs);
      expect(week.sessions.every((s) => s.date >= week.start && s.date <= addDays(week.start, 6))).toBe(true);
      expect(weekday(week.sessions.find((s) => s.kind === "long")!.date)).toBe(longDay);
    }
  });
  it("moves on after a completed week", () => {
    const weeks = build(fullWeek("2026-01-05"), "2026-01-12");
    expect(weeks[0].sessions.map((s) => s.status)).toEqual(["done", "done", "done"]);
    expect([weeks[1].stage, weeks[1].repeats, weeks.length]).toEqual([1, false, 12]);
  });
  it("repeats a half-done week and steps back after an empty one", () => {
    const half = build([run("2026-01-06", 3.5)], "2026-01-12");
    expect([half[1].stage, half[1].repeats, half.length]).toEqual([0, true, 13]);
    const empty = build(fullWeek("2026-01-05"), "2026-01-19");
    expect(empty.slice(0, 3).map((w) => w.stage)).toEqual([0, 1, 0]);
  });
  it("accepts a run done on a different day of the week", () => {
    const [week] = build([run("2026-01-07", 2)], "2026-01-08");
    expect(week.sessions.filter((s) => s.status === "done")).toHaveLength(1);
  });
  it("counts other cardio only for a session moved indoors", () => {
    const bike: Done = { id: 1, date: "2026-01-06", run: false, strength: false, meters: 0, seconds: 1500, fiveK: null };
    expect(build([bike], "2026-01-07")[0].sessions[0].status).toBe("missed");
    const [week] = build([bike], "2026-01-07", { days: { "2026-01-06": "indoor" } });
    expect(week.sessions[0].status).toBe("done");
    expect(week.doneM).toBeGreaterThan(0);
  });
  it("finds the next session, passing over skipped ones", () => {
    const weeks = build([], "2026-01-06", { days: { "2026-01-06": "skip" } });
    expect(nextSession(weeks, "2026-01-06")!.date).toBe("2026-01-08");
  });
  it("ends every easier week with a 5 km check, without making it a big week", () => {
    const weeks = build([], "2026-01-01");
    expect(weeks.map((w) => w.sessions.some((s) => s.kind === "check"))).toEqual([3, 7, 11].reduce((a, i) => a.with(i, true), Array(12).fill(false)));
    for (const i of [3, 7, 11]) expect(weeks[i].targetM).toBeLessThan(weeks[i - 1].targetM);
    expect(build([], "2026-01-01", { checks: false }).some((w) => w.sessions.some((s) => s.kind === "check"))).toBe(false);
  });
  it("reports the 5 km time from a finished check", () => {
    const done = [0, 7, 14].flatMap((d) => [run(addDays("2026-01-06", d), 3), run(addDays("2026-01-08", d), 3), run(addDays("2026-01-10", d), 4)]);
    const check = { ...run("2026-01-31", 4), fiveK: 1700 };
    expect(build([...done, check], "2026-02-01")[3].sessions.find((s) => s.kind === "check")).toMatchObject({ status: "done", result: 1700 });
  });
  it("flags a week that went well over, and one already complete", () => {
    const notice = (miles: number) => weekNotice(build([run("2026-01-06", miles)], "2026-01-07")[0]);
    expect([notice(3), notice(7.5), notice(10)]).toEqual([null, "reached", "over"]);
  });
  it("puts strength on easy days and never holds the plan back", () => {
    const strength = { perWeek: 2, from: "2026-01-08" } as const;
    const lift: Done = { id: 9, date: "2026-01-14", run: false, strength: true, meters: 0, seconds: 1200, fiveK: null };
    const weeks = build([...fullWeek("2026-01-05"), lift], "2026-01-16", { strength, strengthDone: ["2026-01-15"] });
    expect(weeks[0].strength).toMatchObject([{ date: "2026-01-08", status: "missed" }]);
    expect(weeks[1].strength).toMatchObject([{ date: "2026-01-13", status: "done", activityId: 9 }, { date: "2026-01-15", status: "done", byHand: true }]);
    expect(weeks[1].stage).toBe(1);
    expect(weeks[1].doneM).toBe(0);
  });
  it("starts on a Monday", () => expect([nextMonday("2026-12-23"), nextMonday("2026-12-28")]).toEqual(["2026-12-28", "2026-12-28"]));
});

describe("goals", () => {
  const goal = { key: "5k", target: 1500, start: 2100, startDate: "2026-01-01" } as const;
  it("measures progress from where you started", () => {
    expect([progress(goal, 2100), progress(goal, 1800), progress(goal, 1400), progress(goal, 2200)]).toEqual([0, 0.5, 1, 0]);
  });
  it("offers the next round number, never past the target", () => {
    expect(goalText("5k", milestone(goal, 2100, "us"), "us")).toBe("34:00");
    expect(goalText("5k", milestone(goal, 2099, "us"), "us")).toBe("34:00");
    expect(milestone(goal, 1505, "us")).toBe(1500);
    const rhr = { key: "rhr", target: 50, start: 55.3, startDate: "" } as const;
    expect(goalText("rhr", milestone(rhr, 55.3, "us"), "us")).toBe("54 bpm");
    const weight = { key: "weight", target: 80, start: 100, startDate: "" } as const;
    expect(goalText("weight", milestone(weight, 100, "us"), "us")).toBe("215.0 lb");
  });
  it("reads typed targets and rejects nonsense", () => {
    expect([parseGoal("5k", "25:00", "us"), parseGoal("half", "2:00:00", "us")]).toEqual([1500, 7200]);
    expect([parseGoal("5k", "24", "us"), parseGoal("5k", "24:99", "us"), parseGoal("weight", "abc", "us"), parseGoal("weight", "-5", "us")]).toEqual([null, null, null, null]);
    expect(parseGoal("weight", "180 lb", "us")).toBeCloseTo(81.65, 1);
  });
});

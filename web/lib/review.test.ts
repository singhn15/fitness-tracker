import { describe, expect, it } from "vitest";
import { addDays, eachDay } from "./dates";
import { show } from "./format";
import { reviewOf, reviewWeek, type ReviewActivity, type ReviewDay } from "./review";

const START = "2026-02-02";
const day = (date: string, change: Partial<ReviewDay> = {}): ReviewDay =>
  ({ date, sleep_s: 8 * 3600, sleep_need_min: 480, bed_min: -60, hrv: 70, rhr: 55, steps: 8000, ...change });
const run = (date: string, easy = 1): ReviewActivity =>
  ({ date, sport: "run", distance_m: 5000, duration_s: 1800, effort: 60, z1_s: 0, z2_s: 1800 * easy, z3_s: 1800 * (1 - easy), z4_s: 0, z5_s: 0 });
const month = eachDay(addDays(START, -28), addDays(START, 6));
const review = (change: Partial<Parameters<typeof reviewOf>[0]> = {}) => reviewOf({
  start: START, today: "2026-02-09", days: month.map((d) => day(d)), activities: [], notes: {}, unitM: 1000, unit: "km", ...change,
});
const lineOf = (r: ReturnType<typeof review>, key: string) => r.lines.find((l) => l.key === key)!;

describe("weekly review", () => {
  it("writes percentages without a space", () => expect(show(16.2, { unit: "%" })).toBe("16%"));
  it("reviews the finished week, or this one on its last day", () => {
    expect([reviewWeek("2026-02-07"), reviewWeek("2026-02-08"), reviewWeek("2026-02-09")]).toEqual(["2026-01-26", "2026-02-02", "2026-02-02"]);
  });
  it("compares totals with a weekly average", () => {
    const activities = [...[-28, -21, -14, -7].map((n) => run(addDays(START, n))), run(START), run(addDays(START, 2))];
    expect(lineOf(review({ activities }), "running")).toMatchObject({ now: 10, usual: 5 });
  });
  it("doesn't compare totals or count today's steps before the week is over", () => {
    const today = "2026-02-04";
    const days = month.filter((d) => d <= today).map((d) => day(d, d === today ? { steps: 50 } : {}));
    const r = review({ today, days, activities: [run(START)] });
    expect([r.soFar, lineOf(r, "running").usual, lineOf(r, "steps").now]).toEqual([true, null, 8000]);
  });
  it("suggests a bedtime when sleep falls short", () => {
    const days = month.map((d) => day(d, d >= START ? { sleep_s: 7 * 3600 } : {}));
    const { focus } = review({ days, activities: [run(START)] });
    expect(focus.title).toBe("Get to sleep earlier");
    expect(focus.detail).toContain("10:15 PM, instead of 11:00 PM");
  });
  it("puts illness ahead of everything else", () => {
    const days = month.map((d) => day(d, { sleep_s: 5 * 3600 }));
    expect(review({ days, notes: { [addDays(START, 5)]: { tags: ["sick"] } } }).focus.title).toBe("Recover first");
    expect(review({ days, activities: [run(START)], notes: { [START]: { tags: ["sick"] } } }).focus.title).not.toBe("Recover first");
  });
  it("alternates between two standing problems", () => {
    const days = eachDay("2026-01-01", "2026-02-28").map((d) => day(d, { sleep_s: 6 * 3600 }));
    const activities = eachDay("2026-01-01", "2026-02-28").map((d) => run(d, 0.2));
    const titles = [0, 7, 14].map((n) => review({ start: addDays(START, n), today: "2026-03-01", days, activities }).focus.title);
    expect(new Set(titles.slice(0, 2)).size).toBe(2);
    expect(titles[2]).toBe(titles[0]);
  });
  it("notices a week with no activity", () => expect(review().focus.title).toBe("Get moving again"));
  it("says so when nothing needs fixing", () => expect(review({ activities: [run(START)] }).focus.title).toBe("Keep doing what you're doing"));
});

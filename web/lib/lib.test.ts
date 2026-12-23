import { describe, expect, it } from "vitest";
import { niceTicks, tickText } from "./axis";
import { addDays, eachDay, isDate, weekStart } from "./dates";
import { describeLink, readinessReason } from "./explain";
import { clock, hours, show, speedText, stopwatch } from "./format";
import { bestStretch, group, rolling, span } from "./series";

describe("formatting", () => {
  it("wraps clock times around midnight", () => {
    expect([clock(-30), clock(0), clock(720), clock(1439.7)]).toEqual(["11:30 PM", "12:00 AM", "12:00 PM", "12:00 AM"]);
  });
  it("carries rounding into the next unit", () => {
    expect([hours(7.999), stopwatch(59.7), stopwatch(3599.6)]).toEqual(["8h 00m", "1:00", "1:00:00"]);
  });
  it("prints a dash, not zero, for missing values", () => expect(show(null, { unit: "ms" })).toBe("–"));
  it("shows pace for runs and speed for rides", () => {
    expect(speedText("run", 1609.344 / 480, "us")).toBe("8:00 /mi");
    expect(speedText("ride", 10, "metric")).toBe("36.0 km/h");
  });
});

describe("dates", () => {
  it("is unaffected by daylight saving", () => {
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09");
    expect(eachDay("2026-10-31", "2026-11-02")).toHaveLength(3);
  });
  it("starts weeks on Monday", () => expect([weekStart("2026-12-21"), weekStart("2026-12-27")]).toEqual(["2026-12-21", "2026-12-21"]));
  it("rejects bad query dates", () => expect(["2026-13-01", "x", undefined].map(isDate)).toEqual([false, false, false]));
});

describe("series", () => {
  it("needs three measured days for a rolling mean", () => {
    expect(rolling([1, null, 3, 5])).toEqual([null, null, null, 3]);
  });
  it("compares equal, adjacent periods and ignores unknown ranges", () => {
    const s = span({ range: "toString" }, "2021-01-01", "2026-12-31");
    expect(s.key).toBe("90d");
    expect(eachDay(s.from, s.to)).toHaveLength(90);
    expect(eachDay(s.before!.from, s.before!.to)).toHaveLength(90);
    expect(addDays(s.before!.to, 1)).toBe(s.from);
  });
});

it("groups long spans by month and short ones by day", () => {
  expect(span({ range: "all" }, "2021-06-03", "2026-12-23").bucket).toBe("month");
  expect(span({ range: "30d" }, "2021-06-03", "2026-12-23").bucket).toBe("day");
  expect(span({ range: "90d", by: "week" }, "2021-06-03", "2026-12-23").bucket).toBe("week");
  expect(span({ range: "7d", by: "month" }, "2021-06-03", "2026-12-23").chosen).toBeNull();
  const days = eachDay("2026-01-30", "2026-02-02").map((date) => ({ date }));
  expect(group(days, "month").map((g) => [g.date, g.days.length])).toEqual([["2026-01-01", 2], ["2026-02-01", 2]]);
});

it("finds the best run of consecutive values", () => {
  expect(bestStretch([1, 5, 6, 2], 2)).toEqual({ value: 5.5, end: 2 });
  expect(bestStretch([1], 2)).toBeNull();
});

describe("explanations", () => {
  const link = { id: "", x: "load", y: "hrv", lag: 1, expected: -1, question: "", n: 100, rho: -0.3, solid: 1, low_mean: 1, high_mean: -3 };
  it("answers in the direction the question asks", () => {
    expect(describeLink(link).answer).toBe("Yes");
    expect(describeLink({ ...link, rho: 0.3 }).answer).toBe("The opposite");
    expect(describeLink({ ...link, solid: 0 }).answer).toBe("No clear pattern");
  });
  it("names the worst factors first", () => {
    expect(readinessReason({ r_hrv: 50, r_sleep: 20, r_rhr: 90, r_load: null })).toBe("You slept well short of your need, and HRV is below your norm.");
  });
});

describe("axis ticks", () => {
  it("covers the data with round steps", () => {
    expect(niceTicks(13.6, 17)).toEqual([13, 14, 15, 16, 17]);
    expect(niceTicks(0, 41_240)).toEqual([0, 10_000, 20_000, 30_000, 40_000, 50_000]);
    expect(niceTicks(-15.2, 12.6)).toEqual([-20, -10, 0, 10, 20]);
    expect(niceTicks(0, 0)).toContain(0);
  });
  it("steps clocks by hours and writes short labels", () => {
    const ticks = niceTicks(-150, 505, { style: "clock" });
    expect(ticks.every((t) => t % 60 === 0)).toBe(true);
    expect(tickText(-120, { style: "clock" }, ticks)).toBe("10 PM");
    expect(tickText(10, { style: "hours" }, [0, 10])).toBe("10h");
    expect(tickText(15_000, {}, [0, 15_000])).toBe("15K");
  });
});

import { describe, expect, it } from "vitest";
import { airLevel, aqiFromPm25, cleanest, worst, type Hour } from "./air";
import { zoneRange } from "./zones";

const day = (date: string, aqi: (hour: number) => number): Hour[] => Array.from({ length: 24 }, (_, hour) => ({ date, hour, aqi: aqi(hour) }));

describe("air quality", () => {
  it("matches EPA breakpoints", () => {
    expect([0, 9, 35.4, 55.4, 125.4, 225.4, 900].map(aqiFromPm25)).toEqual([0, 50, 100, 150, 200, 300, 500]);
    expect(airLevel(100).label).toBe("Moderate");
    expect(airLevel(151).label).toBe("Unhealthy");
  });
  const hours = day("2026-01-01", (h) => Math.abs(h - 13) * 20 + 50);
  it("finds the cleanest stretch long enough for the run", () => {
    expect(cleanest(hours, "2026-01-01", 40)).toEqual({ from: 13, to: 14, aqi: 50 });
    expect(cleanest(hours, "2026-01-01", 150)).toEqual({ from: 12, to: 15, aqi: 63 });
  });
  it("ignores hours already gone, and the middle of the night", () => {
    expect(cleanest(hours, "2026-01-01", 40, { date: "2026-01-01", hour: 16 })!.from).toBe(16);
    expect(cleanest(hours, "2026-01-01", 40, { date: "2026-01-01", hour: 21 })).toBeNull();
    expect(cleanest(day("2026-01-01", (h) => (h === 3 ? 1 : 90)), "2026-01-01", 40)!.from).toBeGreaterThanOrEqual(6);
  });
  it("returns nothing beyond the forecast", () => expect([cleanest(hours, "2026-01-09", 40), worst(hours, "2026-01-09")]).toEqual([null, null]));
});

describe("heart rate zones", () => {
  it("covers every heart rate once, ending at the maximum", () => {
    const floors = [120, 134, 148, 162, 176];
    expect([0, 3, 4].map((i) => zoneRange(floors, i, 190))).toEqual(["120 to 133 bpm", "162 to 175 bpm", "176 to 190 bpm"]);
    expect(zoneRange(floors, 4)).toBe("176 bpm and up");
  });
});

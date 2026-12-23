"use client";

import { useState } from "react";
import { addDays, daysBetween, showDate, weekStart, weekday } from "@/lib/dates";

export type HeatDay = { date: string; load: number; names: string };

const STEPS = [
  { min: 0.01, color: "#1757ac", label: "Light" },
  { min: 60, color: "#257de0", label: "Moderate" },
  { min: 120, color: "#519ced", label: "Hard" },
  { min: 200, color: "#84b9f3", label: "Very hard" },
];
const fill = (load: number) => STEPS.findLast((s) => load >= s.min)?.color ?? "var(--color-raised)";
const SIZE = 11;
const STEP = 14;

export function Heatmap({ days, from, to }: { days: HeatDay[]; from: string; to: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const known = new Map(days.map((d) => [d.date, d]));
  const start = weekStart(from);
  const count = daysBetween(from, to) + 1;
  const all = Array.from({ length: count }, (_, i) => addDays(from, i));
  const active = hover ? known.get(hover) : null;
  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <svg viewBox={`0 0 ${54 * STEP + 30} ${7 * STEP + 18}`} className="w-full min-w-[720px]" role="img" onPointerLeave={() => setHover(null)}
          aria-label={`Training load calendar, ${days.length} active days between ${showDate(from)} and ${showDate(to)}`}>
          {["Mon", "Wed", "Fri"].map((d, i) => (
            <text key={d} x={0} y={18 + (i * 2 + 1) * STEP - 5} fontSize={10} fill="var(--color-sub)">{d}</text>
          ))}
          {all.filter((d) => d.endsWith("-01")).map((d) => (
            <text key={d} x={30 + Math.floor(daysBetween(start, d) / 7) * STEP} y={10} fontSize={10} fill="var(--color-sub)">
              {showDate(d, "short").split(" ")[0]}
            </text>
          ))}
          {all.map((d) => {
            const x = 30 + Math.floor(daysBetween(start, d) / 7) * STEP;
            const y = 18 + weekday(d) * STEP;
            return (
              <g key={d} onPointerEnter={() => setHover(d)}>
                <rect x={x - 1.5} y={y - 1.5} width={STEP} height={STEP} fill="transparent" />
                <rect x={x} y={y} width={SIZE} height={SIZE} rx={3} fill={fill(known.get(d)?.load ?? 0)}
                  stroke={hover === d ? "var(--color-ink)" : "none"} />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-sm text-sub">
        <span className="min-h-5">
          {hover ? <><span className="text-ink">{showDate(hover)}</span>{" · "}
            {active ? `${active.names}, load ${Math.round(active.load)}` : "Rest day"}</> : "Hover a day for details"}
        </span>
        <ul className="flex flex-wrap gap-3">
          {STEPS.map((s) => (
            <li key={s.label} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

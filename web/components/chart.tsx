"use client";

import { Table2, ChartLine } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import {
  Area, Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer,
  Scatter, Tooltip, XAxis, YAxis,
} from "recharts";
import { niceTicks, tickText } from "@/lib/axis";
import { showDate } from "@/lib/dates";
import { clock, show, type Fmt } from "@/lib/format";

type Value = number | [number, number] | null;
export type Row = { date: string } & Record<string, Value | string>;

export type Series = {
  key: string; label: string; color: string; fmt: Fmt;
  /** `dots` is faint context behind a line. `range` is a floating bar from [low, high]. */
  kind: "line" | "area" | "bar" | "dots" | "range";
  stack?: boolean;
  /** Measured only now and then: join the gaps, and mark each measurement if they fit. */
  sparse?: boolean;
  negativeColor?: string;
};

export type ChartProps = {
  rows: Row[]; series: Series[];
  /** `week` and `month` rows are dated by their first day. `minute` rows put minutes after midnight in `date`. */
  x?: "day" | "week" | "month" | "minute";
  height?: number;
  /** Start the value axis at zero. Always on for bars. */
  zero?: boolean;
  reversed?: boolean;
  band?: { from: number; to: number; label: string };
  line?: { at: number; label: string };
  spans?: { from: string; to: string; label: string }[];
  syncId?: string;
};

const isNil = (v: unknown) => v === null || v === undefined;

const showValue = (value: Value | string | undefined, fmt: Fmt) =>
  Array.isArray(value) ? value.map((v) => show(v, fmt)).join(" – ") : show(value as number | null, fmt);

function showX(date: string, x: ChartProps["x"], long = false): string {
  if (x === "minute") return clock(Number(date));
  if (x === "month") return showDate(date, long ? "fullMonth" : "month");
  if (!long) return showDate(date, "short");
  return x === "week" ? `Week of ${showDate(date)}` : `${showDate(date, "weekday")}, ${showDate(date)}`;
}

function Key({ series }: { series: Series }) {
  const line = series.kind === "line" || series.kind === "area";
  return (
    <span aria-hidden className={line ? "h-0.5 w-3 rounded" : "size-2 rounded-[3px]"}
      style={{ background: series.color, opacity: series.kind === "dots" ? 0.5 : 1 }} />
  );
}

function Tip({ active, label, rows, series, x }: {
  active?: boolean; label?: string | number; rows: Row[]; series: Series[]; x: ChartProps["x"];
}) {
  const row = active && rows.find((r) => r.date === String(label));
  if (!row) return null;
  const shown = series.filter((s) => !isNil(row[s.key]) && !(s.stack && row[s.key] === 0));
  return (
    <div className="pointer-events-none rounded-lg border border-line bg-raised px-3 py-2 text-sm shadow-xl">
      <div className="mb-1 text-sub">{showX(row.date, x, true)}</div>
      {shown.length === 0 && <div className="text-sub">No data</div>}
      {shown.map((s) => (
        <div key={s.key} className="flex items-center gap-2">
          <Key series={s} />
          <span className="font-medium">{showValue(row[s.key], s.fmt)}</span>
          <span className="text-sub">{s.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Chart({
  rows, series, x = "day", height = 220, zero, reversed, band, line, spans, syncId,
}: ChartProps) {
  const gradient = useId();
  if (!rows.some((r) => series.some((s) => !isNil(r[s.key])))) {
    return <div className="grid place-items-center text-sm text-sub" style={{ height }}>No data in this period</div>;
  }
  const stacked = series.filter((s) => s.stack);
  const axisFmt = series[0].fmt;
  const values = rows.flatMap((r) => [
    ...series.filter((s) => !s.stack).flatMap((s) => (isNil(r[s.key]) ? [] : (r[s.key] as number | number[]))),
    ...(stacked.length ? [stacked.reduce((sum, s) => sum + ((r[s.key] as number | null) ?? 0), 0)] : []),
  ]);
  if (band) values.push(band.from, band.to);
  if (line) values.push(line.at);
  if (zero || series.some((s) => s.kind === "bar")) values.push(0);
  const ticks = niceTicks(Math.min(...values), Math.max(...values), axisFmt);
  const labels = ticks.map((t) => tickText(t, axisFmt, ticks));
  const years = x !== "minute" && rows[0].date.slice(0, 4) !== rows[rows.length - 1].date.slice(0, 4);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} syncId={syncId}
        barCategoryGap={rows.length > 60 ? 1 : 2} accessibilityLayer>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={series[0].color} stopOpacity={0.18} />
            <stop offset="100%" stopColor={series[0].color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--color-line)" />
        <XAxis dataKey="date" height={24} ticks={x === "minute" ? ["0", "360", "720", "1080"] : undefined}
          interval={x === "minute" ? 0 : undefined} axisLine={{ stroke: "var(--color-line)" }} tickLine={false} minTickGap={40}
          tick={{ fill: "var(--color-sub)", fontSize: 12 }}
          tickFormatter={(d: string) => (years && rows.length > 60 ? showDate(d, "month") : showX(d, x).replace(":00", ""))} />
        <YAxis axisLine={false} tickLine={false} domain={[ticks[0], ticks[ticks.length - 1]]} ticks={ticks} interval={0}
          reversed={reversed} width={16 + 7 * Math.max(...labels.map((l) => l.length))}
          tick={{ fill: "var(--color-sub)", fontSize: 12 }}
          tickFormatter={(v: number) => tickText(v, axisFmt, ticks)} />
        {band && (
          <ReferenceArea y1={band.from} y2={band.to} fill="var(--color-ink)" fillOpacity={0.05} ifOverflow="extendDomain" />
        )}
        {spans?.map((s) => (
          <ReferenceArea key={s.from} x1={s.from} x2={s.to} fill="var(--color-orange)" fillOpacity={0.16} />
        ))}
        {line && <ReferenceLine y={line.at} stroke="var(--color-sub)" strokeOpacity={0.6} ifOverflow="extendDomain" />}
        <Tooltip isAnimationActive={false} cursor={{ stroke: "var(--color-sub)", strokeOpacity: 0.5, fill: "var(--color-ink)", fillOpacity: 0.05 }}
          content={({ active, label }) => <Tip active={active} label={label} rows={rows} series={series} x={x} />} />
        {series.map((s) => {
          const common = { key: s.key, dataKey: s.key, isAnimationActive: false } as const;
          const { key, ...rest } = common;
          if (s.kind === "dots") return <Scatter key={key} {...rest} fill={s.color} fillOpacity={0.4} shape={<Dot />} />;
          if (s.kind === "area")
            return <Area key={key} {...rest} type="monotone" stroke={s.color} strokeWidth={2} fill={`url(#${gradient})`}
              activeDot={{ r: 4, stroke: "var(--color-card)", strokeWidth: 2 }} />;
          const marks = rows.filter((r) => !isNil(r[s.key])).length <= (s.sparse ? 40 : 14);
          if (s.kind === "line")
            return <Line key={key} {...rest} type="monotone" stroke={s.color} strokeWidth={2} strokeLinecap="round"
              connectNulls={s.sparse}
              dot={marks ? { r: 4, fill: s.color, stroke: "var(--color-card)", strokeWidth: 2 } : false}
              activeDot={{ r: 5, fill: s.color, stroke: "var(--color-card)", strokeWidth: 2 }} />;
          const top = !s.stack || stacked[stacked.length - 1] === s;
          return (
            <Bar key={key} {...rest} fill={s.color} maxBarSize={24} stackId={s.stack ? "stack" : undefined}
              stroke={s.stack ? "var(--color-card)" : undefined} strokeWidth={s.stack ? 1 : 0}
              radius={s.kind === "range" ? 4 : top ? [3, 3, 0, 0] : 0}>
              {s.negativeColor && rows.map((r) => (
                <Cell key={r.date} fill={(r[s.key] as number) < 0 ? s.negativeColor : s.color} />
              ))}
            </Bar>
          );
        })}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function Dot({ cx, cy, fill }: { cx?: number; cy?: number; fill?: string }) {
  return isNil(cx) || isNil(cy) || isNaN(cy!) ? null : <circle cx={cx} cy={cy} r={2} fill={fill} fillOpacity={0.4} />;
}

/** A chart in a card, with a heading, a legend when needed, and a table of the same numbers. */
export function ChartCard({ title, note, headline, className = "", ...chart }: ChartProps & {
  title: string; note?: ReactNode; headline?: ReactNode; className?: string;
}) {
  const [table, setTable] = useState(false);
  const { rows, series, x, height = 220, band, line } = chart;
  const Icon = table ? ChartLine : Table2;
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-card p-5 transition-colors hover:border-[#343a45] ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-medium">{title}</h2>
          {headline}
          {note && <p className="mt-0.5 text-sm text-sub">{note}</p>}
        </div>
        <button type="button" onClick={() => setTable(!table)} aria-pressed={table}
          title={table ? "Show chart" : "Show as table"} aria-label={`${title}: ${table ? "show chart" : "show as table"}`}
          className="-m-1.5 rounded-lg p-1.5 text-sub transition-colors hover:bg-raised hover:text-ink">
          <Icon size={16} aria-hidden />
        </button>
      </div>
      {(series.length > 1 || band || line) && (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-sub">
          {series.length > 1 && series.map((s) => (
            <li key={s.key} className="flex items-center gap-2"><Key series={s} />{s.label}</li>
          ))}
          {band && <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-3 rounded-[3px] bg-ink/15" />{band.label}</li>}
          {line && <li className="flex items-center gap-2"><span aria-hidden className="h-px w-3 bg-sub" />{line.label}</li>}
        </ul>
      )}
      {table ? (
        <div className="overflow-auto" style={{ height }}>
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-card text-left text-sub">
              <tr><th className="py-1.5 pr-4 font-normal">{x === "minute" ? "Time" : x === "week" ? "Week of" : x === "month" ? "Month" : "Date"}</th>
                {series.map((s) => <th key={s.key} className="py-1.5 pr-4 font-normal">{s.label}</th>)}</tr>
            </thead>
            <tbody>
              {rows.filter((r) => series.some((s) => !isNil(r[s.key]))).reverse().map((r) => (
                <tr key={r.date} className="border-t border-line">
                  <td className="py-1.5 pr-4 whitespace-nowrap">{x === "minute" || x === "month" ? showX(r.date, x, true) : showDate(r.date)}</td>
                  {series.map((s) => <td key={s.key} className="py-1.5 pr-4 whitespace-nowrap">{showValue(r[s.key], s.fmt)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Chart {...chart} />}
    </section>
  );
}

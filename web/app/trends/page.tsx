import type { Metadata } from "next";
import { ChartCard, type Row, type Series } from "@/components/chart";
import { RangePicker } from "@/components/range-picker";
import { Delta, PageHeader } from "@/components/ui";
import { bounds, metricPoints, units as getUnits } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { show, type Units } from "@/lib/format";
import { METRICS, metricFmt, type Metric, type MetricKey } from "@/lib/metrics";
import { group, fill, mean, rolling, span, type Span } from "@/lib/series";

export const metadata: Metadata = { title: "Trends" };

const GROUPS: { title: string; keys: MetricKey[] }[] = [
  { title: "Recovery", keys: ["readiness", "hrv", "rhr", "sleep", "sleep_score", "stress", "battery", "respiration"] },
  { title: "Movement", keys: ["steps", "intensity", "calories", "floors"] },
  { title: "Body", keys: ["vo2max", "weight"] },
];

export default async function Trends({ searchParams }: PageProps<"/trends">) {
  const { range } = await searchParams;
  const { first, last } = bounds();
  const period = span(range, first, last);
  const units = getUnits();
  return (
    <>
      <PageHeader title="Trends" note={period.bucket !== "day" ? `${period.bucket === "week" ? "Weekly" : "Monthly"} averages. Hover one chart to read them all.` : "7-day averages over daily values. Hover one chart to read them all."}>
        <RangePicker current={period.key} />
      </PageHeader>
      {GROUPS.map((group) => (
        <section key={group.title} className="mb-8">
          <h2 className="mb-3 text-sm text-sub">{group.title}</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {group.keys.map((key) => <MetricCard key={key} metric={key} period={period} units={units} />)}
          </div>
        </section>
      ))}
    </>
  );
}

function MetricCard({ metric: key, period, units }: { metric: MetricKey; period: Span; units: Units }) {
  const metric: Metric = METRICS[key];
  const fmt = metricFmt(key, units);
  const color = "var(--color-blue)";
  // Six extra days so the 7-day average is complete from the first visible day.
  const points = fill(metricPoints(key, addDays(period.from, -6), period.to, units), addDays(period.from, -6), period.to);
  const visible = points.slice(6);

  let rows: Row[];
  let series: Series[];
  if (metric.sparse) {
    rows = visible; // every day, so uneven gaps between measurements stay visible
    series = [{ key: "value", label: metric.label, color, kind: "line", sparse: true, fmt }];
  } else if (period.bucket !== "day") {
    rows = group(visible, period.bucket).map((w) => ({ date: w.date, value: mean(w.days.map((d) => d.value)) }));
    series = [{ key: "value", label: period.bucket === "week" ? "Weekly average" : "Monthly average", color, kind: metric.bar ? "bar" : "line", fmt }];
  } else {
    const average = rolling(points.map((p) => p.value)).slice(6);
    rows = visible.map((p, i) => ({ date: p.date, value: p.value, average: average[i] }));
    series = metric.bar
      ? [{ key: "value", label: "Daily", color, kind: "bar", fmt }]
      : [{ key: "average", label: "7-day average", color, kind: "line", fmt },
         { key: "value", label: "Daily", color, kind: "dots", fmt }];
  }

  const measured = visible.filter((p) => p.value != null);
  const latest = measured.at(-1)?.value ?? null;
  const now = metric.sparse ? latest : mean(visible.map((p) => p.value));
  const before = period.before && !metric.sparse
    ? mean(metricPoints(key, period.before.from, period.before.to, units).map((p) => p.value)) : null;
  const change = now != null && before != null ? now - before : null;
  const isFlat = change != null && show(Math.abs(change), fmt) === show(0, fmt);

  return (
    <ChartCard title={metric.label} note={metric.about} height={180}
      x={metric.sparse ? "day" : period.bucket} rows={rows} series={series}
      syncId={metric.sparse ? undefined : `trends-${period.key}`}
      headline={
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
          <span className="text-2xl font-semibold tracking-tight">{show(now, fmt)}</span>
          {metric.sparse ? <span className="text-sm text-sub">latest</span>
            : change == null ? <span className="text-sm text-sub">average</span>
              : <Delta change={isFlat ? 0 : change} better={metric.better} against="vs the period before"
                  text={isFlat ? "No change" : show(Math.abs(change), fmt)} />}
        </div>
      } />
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ChartCard, type Row, type Series } from "@/components/chart";
import { RangePicker } from "@/components/range-picker";
import { RouteShape } from "@/components/route-shape";
import { Card, CardTitle, Chips, Delta, Empty, PageHeader, Stat } from "@/components/ui";
import { activities, bounds, efforts, metricPoints, path, routes, units as getUnits, type Activity, type EffortDistance } from "@/lib/data";
import { showDate } from "@/lib/dates";
import { distance, distanceUnit, number, paceSeconds, show, stopwatch, toDistance, type Fmt } from "@/lib/format";
import { bestStretch, bucketStart, fill, group, mean, rolling, span } from "@/lib/series";

export const metadata: Metadata = { title: "Running" };

const DISTANCES: { key: EffortDistance; label: string }[] = [
  { key: "1k", label: "1 km" }, { key: "mile", label: "1 mile" }, { key: "5k", label: "5 km" },
  { key: "10k", label: "10 km" }, { key: "half", label: "Half" },
];
const STRETCH = 8;
const BLUE = "var(--color-blue)";

export default async function Running({ searchParams }: PageProps<"/running">) {
  const query = await searchParams;
  const { first, last } = bounds();
  const period = span(query, first, last, "1y");
  const chosen = DISTANCES.find((d) => d.key === query.d) ?? DISTANCES[2];
  const keep = { ...(typeof query.range === "string" ? { range: query.range } : {}), ...(typeof query.by === "string" ? { by: query.by } : {}) };
  const units = getUnits();
  const unit = distanceUnit(units);
  const feet = units === "us" ? 3.28084 : 1;

  const every = activities("0000", "9999").filter((a) => a.sport === "run").reverse();
  const within = (from: string, to: string) => every.filter((a) => a.date >= from && a.date <= to);
  const runs = within(period.from, period.to);
  const before = period.before && within(period.before.from, period.before.to);
  const total = (list: Activity[]) => toDistance(list.reduce((sum, a) => sum + (a.distance_m ?? 0), 0), units);
  const outdoor = (list: Activity[]) => list.filter((a) => a.flat_speed);
  const pace = (speed: number | null) => (speed ? paceSeconds(speed, units) : null);
  const average = (list: Activity[], key: "flat_speed" | "reference_speed" | "per_beat_m") => mean(list.map((a) => a[key]));

  const paceFmt: Fmt = { style: "pace", unit: `/${unit}` };
  const beatFmt: Fmt = { unit: feet === 1 ? "m" : "ft", digits: 2 };

  // Daily grouping means every run by itself, which is mostly gaps as bars, so volume starts at weeks.
  const volumeBucket = period.bucket === "day" ? (period.key === "7d" ? "day" : "week") : period.bucket;
  const calendar = fill([], period.from, period.to);
  const volume: Row[] = group(calendar, volumeBucket).map(({ date }) => ({
    date, distance: total(runs.filter((a) => bucketStart(a.date, volumeBucket) === date)),
  }));

  /** One line per run with a trend, or one point per week or month. */
  function chart(value: (a: Activity) => number | null, label: string, fmt: Fmt): { rows: Row[]; series: Series[]; x: "day" | "week" | "month" } {
    const measured = every.map((a) => ({ date: a.date, value: value(a) })).filter((p) => p.value != null);
    if (period.bucket !== "day") {
      const groups = new Map(group(measured, period.bucket).map((g) => [g.date, mean(g.days.map((p) => p.value))]));
      return {
        rows: group(calendar, period.bucket).map(({ date }) => ({ date, value: groups.get(date) ?? null })), x: period.bucket,
        series: [{ key: "value", label: `${period.bucket === "week" ? "Weekly" : "Monthly"} average`, color: BLUE, kind: "line", sparse: true, fmt }],
      };
    }
    const daily = group(measured, "day").map((g) => ({ date: g.date, value: mean(g.days.map((p) => p.value)) }));
    const trend = new Map(rolling(daily.map((p) => p.value), 5).map((v, i) => [daily[i].date, v]));
    return {
      rows: fill(daily, period.from, period.to).map((p) => ({ ...p, trend: trend.get(p.date) ?? null })), x: "day",
      series: [
        { key: "trend", label: "5-run average", color: BLUE, kind: "line", sparse: true, fmt },
        { key: "value", label, color: BLUE, kind: "dots", fmt },
      ],
    };
  }

  const measured = every.filter((a) => a.per_beat_m && (a.distance_m ?? 0) >= 2000);
  const best = bestStretch(measured.map((a) => a.per_beat_m!), STRETCH);
  const latest = mean(measured.slice(-STRETCH).map((a) => a.per_beat_m));

  const bestEfforts = efforts(chosen.key).filter((e) => e.date >= period.from && e.date <= period.to);
  const effortBucket = period.bucket === "day" ? "week" : period.bucket;
  const effortBy = new Map(group(bestEfforts, effortBucket).map((g) => [g.date, Math.min(...g.days.map((e) => e.seconds))]));
  const record = Math.min(...efforts(chosen.key).map((e) => e.seconds));

  const speedNow = average(outdoor(runs), "flat_speed");
  const speedBefore = before && average(outdoor(before), "flat_speed");
  const steady = average(runs, "reference_speed");
  const steadyBefore = before && average(before, "reference_speed");
  const vo2 = metricPoints("vo2max", period.from, period.to, units);
  const known = routes().filter((r) => r.sport === "run").sort((a, b) => b.times - a.times || b.last_date.localeCompare(a.last_date));

  return (
    <>
      <PageHeader title="Running" note="Pace and efficiency are adjusted for hills. Treadmill runs count toward distance only.">
        <RangePicker period={period} keep={{ d: chosen.key }} />
      </PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card><Stat label="Distance" value={`${number(total(runs), 1)} ${unit}`}
          note={before && <Delta change={total(runs) - total(before)} better="up" against="vs before" text={`${number(Math.abs(total(runs) - total(before)), 1)} ${unit}`} />} /></Card>
        <Card><Stat label="Runs" value={runs.length}
          note={before && <Delta change={runs.length - before.length} better="up" against="vs before" text={String(Math.abs(runs.length - before.length))} />} /></Card>
        <Card><Stat label="Average pace" value={show(pace(speedNow), paceFmt)} note={<PaceChange now={pace(speedNow)} then={pace(speedBefore)} />} /></Card>
        <Card><Stat label="Pace at 145 to 154 bpm" value={show(pace(steady), paceFmt)} note={<PaceChange now={pace(steady)} then={pace(steadyBefore)} />} /></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Efficiency" height={240} {...chart((a) => (a.per_beat_m ? a.per_beat_m * feet : null), "Each run", beatFmt)}
          note="Ground covered per heartbeat. There is no universal ideal, so the line marks your own best stretch."
          line={best ? { at: best.value * feet, label: `Your best ${STRETCH} runs in a row, ${showDate(measured[best.end].date, "fullMonth")}` } : undefined}
          headline={best && latest ? (
            <p className="mt-1 text-sm"><span className="font-medium">{number((latest / best.value) * 100)}% of your best.</span>{" "}
              <span className="text-sub">Last {STRETCH} runs {show(latest * feet, beatFmt)}, best {show(best.value * feet, beatFmt)}.</span></p>
          ) : undefined} />
        <ChartCard title="Pace at the same heart rate" height={240} reversed
          note="Your pace while your heart rate is 145 to 154 bpm, after a 10-minute warm-up. Rising means fitter. Heat, altitude and poor sleep pull it down."
          {...chart((a) => pace(a.reference_speed), "Each run", paceFmt)} />
        <ChartCard title={`Fastest ${chosen.label}`} height={240} reversed x={effortBucket}
          headline={
            <div className="mt-1 -ml-3">
              <Chips label="Distance" items={DISTANCES.map((d) => ({ key: d.key, label: d.label, active: d.key === chosen.key, query: { ...keep, d: d.key } }))} />
            </div>
          }
          note={`The quickest stretch of that length inside any run, by ${effortBucket}. Faster is higher.`}
          line={Number.isFinite(record) ? { at: record, label: `Personal best, ${stopwatch(record)}` } : undefined}
          rows={group(calendar, effortBucket).map(({ date }) => ({ date, seconds: effortBy.get(date) ?? null }))}
          series={[{ key: "seconds", label: "Fastest", color: BLUE, kind: "line", sparse: true, fmt: { style: "pace" } }]} />
        <ChartCard title={`Distance per ${volumeBucket}`} height={240} x={volumeBucket} rows={volume}
          series={[{ key: "distance", label: "Distance", color: BLUE, kind: "bar", fmt: { unit, digits: 1 } }]} />
        <ChartCard title="Heart rate drift" height={220} line={{ at: 5, label: "Under 5% is a solid aerobic base" }}
          note="How much efficiency fades from the first half of a run to the second. Only steady runs over about 40 minutes count."
          {...chart((a) => (a.drift == null ? null : a.drift * 100), "Each run", { unit: "%", digits: 1 })} />
        <ChartCard title="VO2 max" height={220} note="Garmin's estimate, updated on outdoor runs."
          rows={fill(vo2, period.from, period.to)}
          series={[{ key: "value", label: "VO2 max", color: BLUE, kind: "line", sparse: true, fmt: { digits: 1 } }]} />
      </div>

      <h2 className="mt-8 mb-3 text-sm text-sub">Form</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Cadence" height={180} note="Steps per minute. It rises naturally with speed."
          {...chart((a) => (a.flat_speed ? a.avg_cadence : null), "Each run", { unit: "spm" })} />
        <ChartCard title="Stride length" height={180}
          {...chart((a) => (a.flat_speed && a.stride_m ? a.stride_m * feet : null), "Each run", beatFmt)} />
        <ChartCard title="Ground contact time" height={180} note="Shorter usually means springier. Recorded on newer runs only."
          {...chart((a) => a.contact_ms, "Each run", { unit: "ms" })} />
        <ChartCard title="Vertical ratio" height={180} note="Bounce as a share of stride. Lower is more economical. Newer runs only."
          {...chart((a) => a.vertical_ratio, "Each run", { unit: "%", digits: 1 })} />
      </div>

      <Card className="mt-8">
        <CardTitle note="Runs along the same path in the same direction, matched by GPS. Open one to see how you've progressed on it.">Your routes</CardTitle>
        {known.length ? (
          <ul className="grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
            {known.map((r) => (
              <li key={r.id}>
                <Link href={`/routes/${r.id}`} className="-mx-2 flex items-center gap-4 rounded-lg px-2 py-2.5 transition-colors hover:bg-raised">
                  <RouteShape path={path(r.id)} size={56} className="size-14 shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{r.name}, {distance(r.distance_m, units)}</span>
                    <span className="block text-sm text-sub">{r.times} runs, last {showDate(r.last_date)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <Empty>No route repeated yet.</Empty>}
      </Card>
    </>
  );
}

function PaceChange({ now, then }: { now: number | null; then: number | null }) {
  if (now == null || then == null) return null;
  const change = Math.round(now - then);
  return <Delta change={change} better="down" against={change ? `${change < 0 ? "faster" : "slower"} than before` : "vs before"} text={change ? stopwatch(Math.abs(change)) : "No change"} />;
}

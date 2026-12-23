import type { Metadata } from "next";
import { ChartCard, type Row } from "@/components/chart";
import { RangePicker } from "@/components/range-picker";
import { Card, CardTitle, Empty, PageHeader, SegmentBar, Stat } from "@/components/ui";
import { activities, bounds, days, payload, units as getUnits } from "@/lib/data";
import { hours, number, type Fmt } from "@/lib/format";
import { bucketStart, fill, group, mean, rolling, span } from "@/lib/series";

export const metadata: Metadata = { title: "Training" };

const ZONES = [
  { name: "Zone 1", hint: "Warm up", color: "#1757ac" },
  { name: "Zone 2", hint: "Easy", color: "#257de0" },
  { name: "Zone 3", hint: "Aerobic", color: "#519ced" },
  { name: "Zone 4", hint: "Threshold", color: "#84b9f3" },
  { name: "Zone 5", hint: "Maximum", color: "#cce3fd" },
];

type ZoneConfig = { sport: string; maxHeartRateUsed: number } & Record<`zone${1 | 2 | 3 | 4 | 5}Floor`, number>;

export default async function Training({ searchParams }: PageProps<"/training">) {
  const { range } = await searchParams;
  const { first, last } = bounds();
  const period = span(range, first, last);
  const units = getUnits();
  const model = days(period.from, period.to);
  const done = activities(period.from, period.to);
  const now = model.at(-1);

  const thin = group(model, period.bucket).map(({ date, days }) => ({
    date, fitness: mean(days.map((d) => d.fitness)), fatigue: mean(days.map((d) => d.fatigue)),
    form: mean(days.map((d) => d.form)), load_ratio: mean(days.map((d) => d.load_ratio)),
  }));
  const volumeBucket = period.bucket === "month" ? "month" : "week";
  const volume: Row[] = group(model, volumeBucket).map(({ date }) => {
    const row = { date, run: 0, hike: 0, ski: 0, other: 0 };
    for (const a of done) {
      if (bucketStart(a.date, volumeBucket) !== date) continue;
      const key = a.sport === "run" || a.sport === "hike" || a.sport === "ski" ? a.sport : "other";
      row[key] += a.duration_s / 3600;
    }
    return row;
  });

  const zoned = done.filter((a) => a.z1_s != null && (a.sport === "run" || a.sport === "ride"));
  const seconds = ([1, 2, 3, 4, 5] as const).map((z) => zoned.reduce((sum, a) => sum + (a[`z${z}_s`] ?? 0), 0));
  const zones = payload<ZoneConfig[]>("hr_zones")?.find((z) => z.sport === "DEFAULT");

  // Distance per heartbeat: covering more ground at the same effort means better aerobic fitness.
  const perBeat = units === "us" ? 3.28084 : 1;
  const efficiency: Row[] = done
    .filter((a) => a.sport === "run" && (a.distance_m ?? 0) >= 2000 && a.avg_speed && a.avg_hr)
    .map((a) => ({ date: a.date, value: ((a.avg_speed! * 60) / a.avg_hr!) * perBeat })).reverse();
  const oneRunPerDay = efficiency.filter((r, i) => r.date !== efficiency[i - 1]?.date);
  const half = Math.floor(oneRunPerDay.length / 2);
  const [early, late] = [oneRunPerDay.slice(0, half), oneRunPerDay.slice(half)].map((r) => mean(r.map((p) => p.value as number)));
  const beats = oneRunPerDay.map((r) => r.value as number);
  const smooth = new Map(rolling(beats).map((v, i) => [oneRunPerDay[i].date, v]));
  const efficiencyRows = fill(oneRunPerDay.map((r) => ({ date: r.date, value: r.value as number })), period.from, period.to)
    .map((r) => ({ ...r, trend: smooth.get(r.date) ?? null }));
  const beatFmt: Fmt = { unit: units === "us" ? "ft" : "m", digits: 2 };
  const asHours: Fmt = { style: "hours" };

  return (
    <>
      <PageHeader title="Training"><RangePicker current={period.key} /></PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card><Stat label="Fitness" value={now?.fitness == null ? "–" : number(now.fitness)} note="42-day average load" /></Card>
        <Card><Stat label="Fatigue" value={now?.fatigue == null ? "–" : number(now.fatigue)} note="7-day average load" /></Card>
        <Card><Stat label="Form" value={now?.form == null ? "–" : number(now.form)}
          note={now?.form == null ? null : now.form < 0 ? "Fatigue is above fitness" : "Fresher than your norm"} /></Card>
        <Card><Stat label="Load ratio" value={now?.load_ratio == null ? "–" : `${number(now.load_ratio, 2)}x`}
          note={now?.load_ratio == null ? "Needs steadier training" : "This week vs 4-week norm"} /></Card>
      </div>
      <ChartCard title="Fitness and fatigue" height={280} x={period.bucket} rows={thin.map((d) => ({ date: d.date, fitness: d.fitness, fatigue: d.fatigue }))}
        note="Fitness builds slowly with steady training. Fatigue rises and fades within days." zero
        series={[
          { key: "fitness", label: "Fitness", color: "var(--color-blue)", kind: "area", fmt: {} },
          { key: "fatigue", label: "Fatigue", color: "var(--color-orange)", kind: "line", fmt: {} },
        ]} />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard title="Form" note="Fitness minus fatigue. Below zero you are tired, above zero you are fresh." height={220} x={period.bucket}
          rows={thin.map((d) => ({ date: d.date, form: d.form }))} line={{ at: 0, label: "Balanced" }}
          series={[{ key: "form", label: "Form", color: "var(--color-blue)", negativeColor: "var(--color-orange)", kind: "bar", fmt: {} }]} />
        <ChartCard title="Load ratio" note="Last 7 days against your 4-week norm. Hidden when training is too sparse to compare." height={220} x={period.bucket}
          rows={thin.map((d) => ({ date: d.date, ratio: d.load_ratio }))} zero
          band={{ from: 0.8, to: 1.3, label: "Steady, 0.8 to 1.3" }}
          series={[{ key: "ratio", label: "Load ratio", color: "var(--color-blue)", kind: "line", fmt: { unit: "x", digits: 2 } }]} />
        <ChartCard title={`Hours per ${volumeBucket}`} x={volumeBucket} height={240} rows={volume}
          series={[
            { key: "run", label: "Run", color: "var(--color-blue)", kind: "bar", stack: true, fmt: asHours },
            { key: "hike", label: "Hike", color: "var(--color-aqua)", kind: "bar", stack: true, fmt: asHours },
            { key: "ski", label: "Ski", color: "var(--color-orange)", kind: "bar", stack: true, fmt: asHours },
            { key: "other", label: "Other", color: "var(--color-gray)", kind: "bar", stack: true, fmt: asHours },
          ]} />
        <ChartCard title="Running efficiency" height={240} rows={efficiencyRows}
          note={`Distance covered per heartbeat on runs over 2 km. Higher is better.${early && late && half >= 4
            ? ` The later half of this period averaged ${Math.abs((late / early - 1) * 100).toFixed(1)}% ${late >= early ? "higher" : "lower"}.` : ""}`}
          series={beats.length <= 14
            ? [{ key: "value", label: "Per heartbeat", color: "var(--color-blue)", kind: "line", sparse: true, fmt: beatFmt }]
            : [{ key: "trend", label: "7-run average", color: "var(--color-blue)", kind: "line", sparse: true, fmt: beatFmt },
               { key: "value", label: "Each run", color: "var(--color-blue)", kind: "dots", fmt: beatFmt }]} />
      </div>
      <Card className="mt-4">
        <CardTitle note={zoned.length ? `${zoned.length} runs and rides with zone data` : undefined}>Time in heart rate zones</CardTitle>
        {zoned.length ? (
          <>
            <SegmentBar label="Time in zones" parts={ZONES.map((z, i) => ({ label: `${z.name}, ${z.hint.toLowerCase()}`, color: z.color, value: seconds[i], text: hours(seconds[i] / 3600) }))} />
            <p className="mt-5 text-sm">
              {Math.round(((seconds[0] + seconds[1]) / seconds.reduce((a, b) => a + b, 0)) * 100)}% of this was easy (zones 1 and 2).{" "}
              <span className="text-sub">Endurance plans usually aim for around 80%.</span>
            </p>
          </>
        ) : <Empty>Garmin has no zone data for runs or rides in this period.</Empty>}
        {zones && (
          <p className="mt-2 text-sm text-sub">
            Your zones start at {[1, 2, 3, 4, 5].map((z) => zones[`zone${z as 1}Floor`]).join(", ")} bpm, from a maximum of {zones.maxHeartRateUsed}. If that maximum is wrong, so are the zones.
          </p>
        )}
      </Card>
    </>
  );
}

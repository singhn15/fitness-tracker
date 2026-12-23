import type { Metadata } from "next";
import Link from "next/link";
import { ChartCard, type Row } from "@/components/chart";
import { RangePicker } from "@/components/range-picker";
import { Card, CardTitle, Empty, PageHeader, SegmentBar, Stat } from "@/components/ui";
import { activities, bounds, days, fitnessPeak, zoneFloors } from "@/lib/data";
import { addDays, showDate } from "@/lib/dates";
import { hours, number, type Fmt } from "@/lib/format";
import { readProfile } from "@/lib/profile";
import { bucketStart, group, mean, span } from "@/lib/series";

export const metadata: Metadata = { title: "Training" };

const ZONES = [
  { name: "Zone 1", hint: "Very light", color: "#1757ac" },
  { name: "Zone 2", hint: "Easy", color: "#257de0" },
  { name: "Zone 3", hint: "Steady", color: "#519ced" },
  { name: "Zone 4", hint: "Threshold", color: "#84b9f3" },
  { name: "Zone 5", hint: "Maximum", color: "#cce3fd" },
];

export default async function Training({ searchParams }: PageProps<"/training">) {
  const { first, last } = bounds();
  const period = span(await searchParams, first, last);
  const model = days(period.from, period.to);
  const done = activities(period.from, period.to);
  const now = model.at(-1);
  const peak = fitnessPeak();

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
  const floors = zoneFloors();
  const { maxHr, restingHr } = readProfile();

  const effort = group(activities(addDays(period.from, -150), period.to).reverse(), volumeBucket);
  const effortBy = new Map(effort.map((g) => [g.date, g.days.reduce((sum, a) => sum + (a.effort ?? 0), 0)]));
  const effortRows: Row[] = volume.map(({ date }) => ({
    date, effort: effortBy.get(date) ?? 0,
    usual: mean([1, 2, 3, 4].map((n) => effortBy.get(bucketStart(addDays(date, volumeBucket === "week" ? -7 * n : -30 * n + 14), volumeBucket)) ?? 0)),
  }));

  const asHours: Fmt = { style: "hours" };

  return (
    <>
      <PageHeader title="Training"><RangePicker period={period} /></PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card><Stat label="Fitness" value={now?.fitness == null ? "–" : number(now.fitness)} note="42-day average load" /></Card>
        <Card><Stat label="Fatigue" value={now?.fatigue == null ? "–" : number(now.fatigue)} note="7-day average load" /></Card>
        <Card><Stat label="Form" value={now?.form == null ? "–" : number(now.form)}
          note={now?.form == null ? null : now.form < 0 ? "Fatigue is above fitness" : "Fresher than your norm"} /></Card>
        <Card><Stat label="Load ratio" value={now?.load_ratio == null ? "–" : `${number(now.load_ratio, 2)}x`}
          note={now?.load_ratio == null ? "Needs steadier training" : "This week vs 4-week norm"} /></Card>
      </div>
      <ChartCard title="Fitness and fatigue" height={280} x={period.bucket} rows={thin.map((d) => ({ date: d.date, fitness: d.fitness, fatigue: d.fatigue }))}
        note={`Both are average daily training load: fitness over about 6 weeks, fatigue over 1. There is no maximum.${peak ? ` Your peak was ${number(peak.fitness)} on ${showDate(peak.date)}.` : ""}`} zero
        series={[
          { key: "fitness", label: "Fitness", color: "var(--color-blue)", kind: "area", fmt: {} },
          { key: "fatigue", label: "Fatigue", color: "var(--color-orange)", kind: "line", fmt: {} },
        ]} />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard title="Form" note="Fitness minus fatigue. Below zero, this week was harder than you are used to: normal while building. Above zero, you are rested: good before a race, but fitness fades if it lasts." height={220} x={period.bucket}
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
        <ChartCard title={`Relative effort per ${volumeBucket}`} x={volumeBucket} height={240} rows={effortRows}
          note="Heart rate minutes, weighted by zone: a minute in zone 1 counts 1, in zone 5 it counts 5. It lets a short hard run and a long easy hike be compared."
          series={[
            { key: "effort", label: "Effort", color: "var(--color-blue)", kind: "bar", fmt: {} },
            { key: "usual", label: `Average of the 4 ${volumeBucket}s before`, color: "var(--color-orange)", kind: "line", fmt: {} },
          ]} />
      </div>
      <Card className="mt-4">
        <CardTitle note={zoned.length ? `${zoned.length} runs and rides. Your current zones are applied to every one, so periods compare fairly.` : undefined}>Time in heart rate zones</CardTitle>
        {zoned.length ? (
          <>
            <SegmentBar label="Time in zones" parts={ZONES.map((z, i) => ({ label: `${z.name}, ${z.hint.toLowerCase()}`, color: z.color, value: seconds[i], text: hours(seconds[i] / 3600) }))} />
            <p className="mt-5 text-sm">
              {Math.round(((seconds[0] + seconds[1]) / seconds.reduce((a, b) => a + b, 0)) * 100)}% of this was easy (zones 1 and 2).{" "}
              <span className="text-sub">Endurance plans usually aim for around 80%.</span>
            </p>
          </>
        ) : <Empty>No runs or rides with heart rate in this period.</Empty>}
        {floors.length > 0 && (
          <p className="mt-2 text-sm text-sub">
            Your zones start at {floors.join(", ")} bpm{maxHr ? `, from a maximum of ${maxHr} and a resting rate of ${restingHr}. ` : ", from Garmin. "}
            <Link href="/plan#heart-rate" className="underline underline-offset-4 hover:text-ink">Change</Link>
          </p>
        )}
      </Card>
    </>
  );
}

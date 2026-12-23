import type { Metadata } from "next";
import { ChartCard, type Row } from "@/components/chart";
import { RangePicker } from "@/components/range-picker";
import { Card, CardTitle, Meter, PageHeader, Stat } from "@/components/ui";
import { bounds, days } from "@/lib/data";
import { weekday } from "@/lib/dates";
import { clock, hours, number, type Fmt } from "@/lib/format";
import { group, mean, span } from "@/lib/series";

export const metadata: Metadata = { title: "Sleep" };

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default async function Sleep({ searchParams }: PageProps<"/sleep">) {
  const { range } = await searchParams;
  const { first, last } = bounds();
  const period = span(range, first, last, "30d");
  const nights = days(period.from, period.to);
  const slept = nights.filter((n) => n.sleep_s);

  const h = (seconds: number | null) => (seconds == null ? null : seconds / 3600);
  const need = mean(slept.map((n) => n.sleep_need_min));
  const beds = slept.map((n) => n.bed_min).filter((b): b is number => b != null).sort((a, b) => a - b);
  const quantile = (q: number) => beds[Math.floor((beds.length - 1) * q)];
  const enough = slept.filter((n) => n.sleep_s! / 60 >= (n.sleep_need_min ?? 480)).length;

  const groups = group(nights, period.bucket);
  const rows: Row[] = groups.map(({ date, days }) => {
    const bed = mean(days.map((n) => n.bed_min));
    const wake = mean(days.map((n) => n.wake_min));
    return {
      date,
      deep: h(mean(days.map((n) => n.deep_s))), rem: h(mean(days.map((n) => n.rem_s))), light: h(mean(days.map((n) => n.light_s))),
      score: mean(days.map((n) => n.sleep_score)),
      window: bed != null && wake != null ? [bed, wake] : null,
    };
  });
  const x = period.bucket;
  const asHours: Fmt = { style: "hours" };
  const byDay = WEEKDAYS.map((name, i) => ({ name, value: h(mean(slept.filter((n) => weekday(n.date) === i).map((n) => n.sleep_s))) }));
  const longest = Math.max(...byDay.map((d) => d.value ?? 0));

  return (
    <>
      <PageHeader title="Sleep" note="Nights are dated by the morning you woke up."><RangePicker current={period.key} /></PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card><Stat label="Average sleep" value={slept.length ? hours(mean(slept.map((n) => n.sleep_s))! / 3600) : "–"}
          note={need == null ? null : `Estimated need ${hours(need / 60)}`} /></Card>
        <Card><Stat label="Nights you slept enough" value={`${enough} of ${slept.length}`} note={need == null ? "Against 8 hours" : "Against that night's need"} /></Card>
        <Card><Stat label="Average score" value={number(mean(slept.map((n) => n.sleep_score)) ?? 0)} note="Out of 100" /></Card>
        <Card><Stat label="Typical bedtime" value={beds.length ? clock(quantile(0.5)) : "–"}
          note={beds.length > 4 ? `Half your nights: ${clock(quantile(0.25))} to ${clock(quantile(0.75))}` : null} /></Card>
      </div>
      <ChartCard title="Sleep stages" note={period.bucket === "day" ? undefined : `Average per night, by ${period.bucket}`} x={x} height={260} rows={rows}
        line={need == null ? undefined : { at: need / 60, label: "Estimated need" }}
        series={[
          { key: "deep", label: "Deep", color: "var(--color-violet)", kind: "bar", stack: true, fmt: asHours },
          { key: "rem", label: "REM", color: "var(--color-aqua)", kind: "bar", stack: true, fmt: asHours },
          { key: "light", label: "Light", color: "var(--color-blue)", kind: "bar", stack: true, fmt: asHours },
        ]} />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard title="When you sleep" note="Each bar runs from falling asleep to waking" x={x} height={240} rows={rows} reversed
          series={[{ key: "window", label: "Asleep", color: "var(--color-blue)", kind: "range", fmt: { style: "clock" } }]} />
        <ChartCard title="Sleep score" x={x} height={240} rows={rows}
          series={[{ key: "score", label: "Score", color: "var(--color-blue)", kind: "line", fmt: {} }]} />
        <Card className="lg:col-span-2">
          <CardTitle note="Average time asleep for the night ending that morning">By day of the week</CardTitle>
          <ul className="space-y-3">
            {byDay.map((d) => (
              <li key={d.name} className="grid grid-cols-[6rem_1fr_4.5rem] items-center gap-4 text-sm">
                <span className="text-sub">{d.name}</span>
                <Meter value={d.value ?? 0} max={longest} label={`${d.name} sleep`} />
                <span className="text-right tabular-nums">{d.value == null ? "–" : hours(d.value)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

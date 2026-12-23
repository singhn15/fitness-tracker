import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityList } from "@/components/activity-list";
import { ChartCard } from "@/components/chart";
import { RouteShape } from "@/components/route-shape";
import { Card, CardTitle, PageHeader, Stat } from "@/components/ui";
import { onRoute, path, route, units as getUnits } from "@/lib/data";
import { showDate } from "@/lib/dates";
import { distance, distanceUnit, paceSeconds, show, stopwatch, type Fmt } from "@/lib/format";
import { SPORTS } from "@/lib/metrics";
import { fill } from "@/lib/series";

export const metadata: Metadata = { title: "Route" };

export default async function RoutePage({ params }: PageProps<"/routes/[id]">) {
  const { id } = await params;
  const found = /^\d+$/.test(id) ? route(Number(id)) : undefined;
  if (!found) notFound();
  const units = getUnits();
  const unit = distanceUnit(units);
  const done = onRoute(found.id);
  const timed = done.filter((a) => a.avg_speed);
  const pace = (speed: number) => paceSeconds(speed, units);
  const paceFmt: Fmt = { style: "pace", unit: `/${unit}` };
  const feet = units === "us" ? 3.28084 : 1;
  const best = timed.reduce((a, b) => (b.avg_speed! > a.avg_speed! ? b : a), timed[0]);
  const [latest, oldest] = [timed[0], timed[timed.length - 1]];
  const change = latest && oldest ? Math.round(pace(oldest.avg_speed!) - pace(latest.avg_speed!)) : 0;
  const daily = (value: (a: (typeof done)[number]) => number | null) =>
    fill([...done].reverse().map((a) => ({ date: a.date, value: value(a) })), found.first_date, found.last_date);
  const efficient = done.filter((a) => a.per_beat_m).length >= 2;

  return (
    <>
      <Link href="/running" className="mb-4 inline-flex items-center gap-1.5 text-sm text-sub hover:text-ink"><ArrowLeft size={15} aria-hidden />Running</Link>
      <PageHeader title={`${found.name}, ${distance(found.distance_m, units)}`}
        note={`${SPORTS[found.sport].label} route done ${found.times} times between ${showDate(found.first_date)} and ${showDate(found.last_date)}`} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="grid place-items-center"><RouteShape path={path(found.id)} size={240} className="w-full max-w-60" /></Card>
        <Card className="lg:col-span-2">
          <div className="grid h-full content-center gap-6 sm:grid-cols-3">
            {best && <Stat label="Best pace" value={show(pace(best.avg_speed!), paceFmt)} note={showDate(best.date)} />}
            {latest && <Stat label="Latest pace" value={show(pace(latest.avg_speed!), paceFmt)} note={showDate(latest.date)} />}
            {latest && <Stat label="First to latest" value={change === 0 ? "No change" : stopwatch(Math.abs(change))}
              note={change === 0 ? undefined : `${change > 0 ? "faster" : "slower"} per ${unit}`} />}
          </div>
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard title="Pace on this route" note="Faster is higher" height={240} reversed rows={daily((a) => (a.avg_speed ? pace(a.avg_speed) : null))}
          series={[{ key: "value", label: "Pace", color: "var(--color-blue)", kind: "line", sparse: true, fmt: paceFmt }]} />
        <ChartCard title={efficient ? "Efficiency on this route" : "Average heart rate"} height={240}
          note={efficient ? "Ground covered per heartbeat. Higher at the same pace means fitter." : "Lower at the same pace means fitter."}
          rows={daily((a) => (efficient ? a.per_beat_m && a.per_beat_m * feet : a.avg_hr))}
          series={[{ key: "value", label: efficient ? "Per heartbeat" : "Heart rate", color: "var(--color-blue)", kind: "line", sparse: true,
            fmt: efficient ? { unit: feet === 1 ? "m" : "ft", digits: 2 } : { unit: "bpm" } }]} />
      </div>
      <Card className="mt-4"><CardTitle>Every time</CardTitle><ActivityList items={done} units={units} /></Card>
    </>
  );
}

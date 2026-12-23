import { ArrowLeft, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityList } from "@/components/activity-list";
import { ChartCard } from "@/components/chart";
import { RouteShape } from "@/components/route-shape";
import { Card, CardTitle, PageHeader, SegmentBar, Stat } from "@/components/ui";
import { activities, activity, onRoute, path, units as getUnits } from "@/lib/data";
import { showDate } from "@/lib/dates";
import { clock, distance, distanceUnit, elevation, hours, number, paceSeconds, speedText, titleCase, type Fmt } from "@/lib/format";
import { fill, mean, rolling } from "@/lib/series";

export const metadata: Metadata = { title: "Activity" };

const ZONE_COLORS = ["#1757ac", "#257de0", "#519ced", "#84b9f3", "#cce3fd"];

export default async function ActivityPage({ params }: PageProps<"/activities/[id]">) {
  const { id } = await params;
  const a = /^\d+$/.test(id) ? activity(Number(id)) : undefined;
  if (!a) notFound();
  const units = getUnits();
  const paceFmt: Fmt = { style: "pace", unit: `/${distanceUnit(units)}` };
  const [h, m] = a.start_local.slice(11, 16).split(":").map(Number);
  const zones = [a.z1_s, a.z2_s, a.z3_s, a.z4_s, a.z5_s];

  const paced = a.sport === "run" || a.sport === "hike";
  const similar = paced && a.distance_m && a.avg_speed
    ? activities("0000", "9999").filter((b) => b.sport === a.sport && b.avg_speed && b.distance_m
        && Math.abs(b.distance_m / a.distance_m! - 1) <= 0.15) : [];
  const others = similar.filter((b) => b.id !== a.id);
  const usual = mean(others.map((b) => paceSeconds(b.avg_speed!, units)));
  const pace = a.avg_speed ? paceSeconds(a.avg_speed, units) : null;
  const gap = usual != null && pace != null ? Math.round(usual - pace) : null;
  const rank = similar.filter((b) => b.avg_speed! > a.avg_speed!).length + 1;
  const byDate = [...similar].reverse().filter((b, i, list) => b.date !== list[i - 1]?.date);

  const paces = byDate.map((b) => paceSeconds(b.avg_speed!, units));
  const smooth = new Map(rolling(paces).map((v, i) => [byDate[i].date, v]));

  const matched = a.route_id == null ? [] : onRoute(a.route_id);
  const matchedRank = matched.filter((b) => (b.avg_speed ?? 0) > (a.avg_speed ?? 0)).length + 1;
  const outline = path(a.id);
  const scored = activities("0000", "9999").filter((b) => b.effort != null);
  const harder = a.effort == null ? null : Math.round((scored.filter((b) => b.effort! < a.effort!).length / scored.length) * 100);

  const stats: [string, string][] = [
    ["Distance", distance(a.distance_m, units, 2)],
    ["Time", hours(a.duration_s / 3600)],
    [paced ? "Average pace" : "Average speed", speedText(a.sport, a.avg_speed, units)],
    ["Elevation gain", elevation(a.elevation_m, units)],
    ["Average heart rate", a.avg_hr == null ? "–" : `${number(a.avg_hr)} bpm`],
    ["Maximum heart rate", a.max_hr == null ? "–" : `${number(a.max_hr)} bpm`],
    ["Relative effort", a.effort == null ? "–" : number(a.effort)],
    ["Training load", a.load == null ? "–" : number(a.load)],
    ["Calories", a.calories == null ? "–" : number(a.calories)],
    ["Average power", a.avg_power == null ? "–" : `${number(a.avg_power)} W`],
    ["Cadence", a.avg_cadence == null ? "–" : number(a.avg_cadence)],
    ["Aerobic effect", a.te_aerobic == null ? "–" : `${number(a.te_aerobic, 1)} of 5`],
    ["Anaerobic effect", a.te_anaerobic == null ? "–" : `${number(a.te_anaerobic, 1)} of 5`],
  ];

  return (
    <>
      <Link href="/activities" className="mb-4 inline-flex items-center gap-1.5 text-sm text-sub hover:text-ink"><ArrowLeft size={15} aria-hidden />Activities</Link>
      <PageHeader title={a.name ?? titleCase(a.type)}
        note={[titleCase(a.type), `${showDate(a.date)} at ${clock(h * 60 + m)}`, a.location].filter(Boolean).join(" · ")}>
        <a href={`https://connect.garmin.com/modern/activity/${a.id}`} target="_blank" rel="noreferrer"
          className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm transition-colors hover:bg-raised">
          Map and splits in Garmin<ExternalLink size={14} aria-hidden /></a>
      </PageHeader>
      <Card>
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
          {stats.filter(([, v]) => v !== "–").map(([label, value]) => <Stat key={label} label={label} value={value} />)}
        </div>
        {a.te_label && a.te_label !== "UNKNOWN" && <p className="mt-6 text-sm text-sub">Garmin classed this as <span className="text-ink">{titleCase(a.te_label).toLowerCase().replace("vo2", "VO2")}</span> training.</p>}
      </Card>
      {harder != null && a.effort != null && (
        <p className="mt-4 px-1 text-sm text-sub">
          Relative effort {number(a.effort)} is higher than {harder}% of your activities, at {number(a.effort / (a.duration_s / 3600))} an hour.
        </p>
      )}
      {outline.length > 0 && (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Card className="grid place-items-center"><RouteShape path={outline} size={240} className="w-full max-w-60" /></Card>
          <Card className="lg:col-span-2">
            <CardTitle note={matched.length ? `${matchedRank === 1 ? "Your fastest" : `Number ${matchedRank} by pace`} of ${matched.length} on this route` : undefined}>Same route</CardTitle>
            {matched.length ? (
              <>
                <ActivityList items={matched.filter((b) => b.id !== a.id).slice(0, 4)} units={units} />
                <Link href={`/routes/${a.route_id}`} className="mt-3 inline-block text-sm text-sub underline-offset-4 hover:text-ink hover:underline">Progress on this route</Link>
              </>
            ) : <p className="text-sm text-sub">You haven&apos;t repeated this route yet. When you do, the two will be compared here.</p>}
          </Card>
        </div>
      )}
      {zones.some((z) => z) && (
        <Card className="mt-4"><CardTitle>Heart rate zones</CardTitle>
          <SegmentBar label="Time in zones" parts={zones.map((z, i) => ({ label: `Zone ${i + 1}`, value: z ?? 0, color: ZONE_COLORS[i], text: hours((z ?? 0) / 3600) }))} />
        </Card>
      )}
      {others.length >= 3 && gap != null && (
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          <ChartCard title="Against similar distances" height={240} reversed rows={fill(byDate.map((b, i) => ({ date: b.date, value: paces[i] })), byDate[0].date, byDate[byDate.length - 1].date)
              .map((r) => ({ date: r.date, pace: r.value, trend: smooth.get(r.date) ?? null }))}
            note={`${gap === 0 ? "Right at" : `${Math.abs(gap)} seconds per ${distanceUnit(units)} ${gap > 0 ? "faster" : "slower"} than`} your average for this distance. Ranked ${rank} of ${similar.length}. Faster is higher.`}
            line={{ at: pace!, label: "This activity" }}
            series={[
              { key: "trend", label: "7-activity average", color: "var(--color-blue)", kind: "line", sparse: true, fmt: paceFmt },
              { key: "pace", label: "Each activity", color: "var(--color-blue)", kind: "dots", fmt: paceFmt },
            ]} />
          <Card><CardTitle>Most recent similar</CardTitle><ActivityList items={others.slice(0, 5)} units={units} /></Card>
        </div>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { Heatmap, type HeatDay } from "@/components/heatmap";
import { Card, CardTitle, Empty, PageHeader } from "@/components/ui";
import { activities, bounds, records, units as getUnits, type PersonalRecord } from "@/lib/data";
import { showDate } from "@/lib/dates";
import { distance, elevation, hours, number, stopwatch, titleCase, type Units } from "@/lib/format";
import { SPORTS } from "@/lib/metrics";

export const metadata: Metadata = { title: "Activities" };

const PAGE = 25;

const recordValue = (r: PersonalRecord, units: Units) =>
  r.unit === "s" ? stopwatch(r.value) : r.unit === "m" ? distance(r.value, units, 2)
    : r.unit === "elev" ? elevation(r.value, units) : number(r.value);

export default async function Activities({ searchParams }: PageProps<"/activities">) {
  const query = await searchParams;
  const { last } = bounds();
  const everything = activities("0000", "9999");
  const years = [...new Set([last.slice(0, 4), ...everything.map((a) => a.date.slice(0, 4))])];
  const year = years.find((y) => y === query.year) ?? years[0];
  const inYear = everything.filter((a) => a.date.startsWith(year));
  const sports = Object.keys(SPORTS).filter((s) => inYear.some((a) => a.sport === s));
  const sport = sports.find((s) => s === query.sport);
  const shown = inYear.filter((a) => !sport || a.sport === sport);
  const limit = Math.max(PAGE, Number(query.show) || PAGE);
  const units = getUnits();

  const heat = new Map<string, HeatDay>();
  for (const a of shown) {
    const day = heat.get(a.date);
    const name = a.name ?? titleCase(a.type);
    if (day) { day.load += a.load ?? 0; day.names += `, ${name}`; }
    else heat.set(a.date, { date: a.date, load: a.load || 1, names: name });
  }
  const end = `${year}-12-31` < last ? `${year}-12-31` : last;
  const total = (key: "distance_m" | "duration_s" | "elevation_m") => shown.reduce((sum, a) => sum + (a[key] ?? 0), 0);
  const link = (next: Record<string, string | undefined>) => ({
    query: Object.fromEntries(Object.entries({ year, sport, ...next }).filter((e): e is [string, string] => !!e[1])),
  });

  return (
    <>
      <PageHeader title="Activities" note={`${shown.length} in ${year}: ${hours(total("duration_s") / 3600)}, ${distance(total("distance_m"), units, 0)}${sport === "ski" || !sport && sports.includes("ski") ? "" : `, ${elevation(total("elevation_m"), units)} climbed`}`} />
      <div className="mb-4 flex flex-wrap gap-x-6 gap-y-3">
        <Chips label="Year" items={years.map((y) => ({ key: y, label: y, active: y === year, href: link({ year: y, sport: undefined }) }))} />
        <Chips label="Sport" items={[
          { key: "all", label: "All", active: !sport, href: link({ sport: undefined }) },
          ...sports.map((s) => ({ key: s, label: SPORTS[s].label, active: s === sport, href: link({ sport: s }) })),
        ]} />
      </div>
      <Card className="mb-4"><Heatmap days={[...heat.values()]} from={`${year}-01-01`} to={end} /></Card>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {shown.length ? <ActivityList items={shown.slice(0, limit)} units={units} /> : <Empty>No activities recorded in {year}.</Empty>}
          {shown.length > limit && (
            <Link href={link({ show: String(limit + PAGE) })} scroll={false}
              className="mt-3 block rounded-xl border border-line py-2 text-center text-sm transition-colors hover:bg-raised">Show more</Link>
          )}
        </Card>
        <Card>
          <CardTitle note="All time, from your synced activities">Personal records</CardTitle>
          <ul className="divide-y divide-line">
            {records().map((r) => (
              <li key={r.kind}>
                <Link href={`/activities/${r.activity_id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-raised">
                  <span><span className="block text-sm">{r.label}</span><span className="block text-sm text-sub">{showDate(r.date)}</span></span>
                  <span className="font-medium tabular-nums">{recordValue(r, units)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

type Chip = { key: string; label: string; active: boolean; href: { query: Record<string, string> } };

function Chips({ label, items }: { label: string; items: Chip[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1 text-sm">
      {items.map((i) => (
        <Link key={i.key} href={i.href} scroll={false} aria-current={i.active ? "true" : undefined}
          className={`rounded-lg px-3 py-1.5 transition-colors ${i.active ? "bg-raised text-ink" : "text-sub hover:text-ink"}`}>{i.label}</Link>
      ))}
    </nav>
  );
}

import Link from "next/link";
import type { Activity } from "@/lib/data";
import { showDate } from "@/lib/dates";
import { distance, hours, number, speedText, titleCase, type Units } from "@/lib/format";
import { SPORTS } from "@/lib/metrics";

const COLUMNS = "gap-x-4 @xl:grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_6.5rem_3rem]";

export function ActivityList({ items, units }: { items: Activity[]; units: Units }) {
  return (
    <div className="@container">
      <div aria-hidden className={`hidden pb-2 text-sm text-sub ${COLUMNS} @xl:grid`}>
        <span /><span className="text-right">Distance</span><span className="text-right">Time</span>
        <span className="text-right">Pace</span><span className="text-right" title="Relative effort">Effort</span>
      </div>
    <ul className="divide-y divide-line">
      {items.map((a) => (
        <li key={a.id}>
          <Link href={`/activities/${a.id}`}
            className={`-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center rounded-lg px-2 py-3 transition-colors hover:bg-raised ${COLUMNS}`}>
            <span className="flex min-w-0 items-center gap-3">
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: SPORTS[a.sport].color }} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{a.name ?? titleCase(a.type)}</span>
                <span className="block truncate text-sm text-sub">{showDate(a.date)} · {titleCase(a.type)}</span>
              </span>
            </span>
            <span className="text-right text-sm tabular-nums">{distance(a.distance_m, units)}
              <span className="block text-sub @xl:hidden">{hours(a.duration_s / 3600)}</span></span>
            <span className="hidden text-right text-sm tabular-nums @xl:block">{hours(a.duration_s / 3600)}</span>
            <span className="hidden text-right text-sm text-sub tabular-nums @xl:block">{speedText(a.sport, a.avg_speed, units)}</span>
            <span className="hidden text-right text-sm text-sub tabular-nums @xl:block" >{a.effort == null ? "–" : number(a.effort)}</span>
          </Link>
        </li>
      ))}
    </ul>
    </div>
  );
}

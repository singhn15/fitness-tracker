import { SegmentBar } from "@/components/ui";
import { hours } from "@/lib/format";
import { ZONES, zoneRange } from "@/lib/zones";

/** Each zone's color and heart rates, plus time spent in it when `seconds` is given. */
export function ZoneTable({ floors, maxHr, seconds }: { floors: number[]; maxHr?: number; seconds?: number[] }) {
  if (floors.length !== ZONES.length) return null;
  const total = seconds?.reduce((a, b) => a + b, 0) ?? 0;
  return (
    <div>
      {seconds && total > 0 && (
        <div className="mb-3">
          <SegmentBar label="Time in zones" legend={false} parts={ZONES.map((z, i) => ({ label: z.name, value: seconds[i], color: z.color, text: hours(seconds[i] / 3600) }))} />
        </div>
      )}
      <ul className="@container divide-y divide-line text-sm">
        {ZONES.map((z, i) => (
          <li key={z.name} className="grid grid-cols-[0.75rem_minmax(0,1fr)_auto] items-center gap-x-3 py-2.5">
            <span aria-hidden className="h-7 w-1.5 rounded-full" style={{ background: z.color }} />
            <span className="min-w-0">
              <span className="block"><span className="font-medium">{z.name}</span> <span className="text-sub">{z.label}</span></span>
              <span className="block text-sub">{z.use}</span>
            </span>
            <span className="text-right tabular-nums">
              <span className="block font-medium">{zoneRange(floors, i, maxHr)}</span>
              {seconds && total > 0 && <span className="block text-sub">{hours(seconds[i] / 3600)}, {Math.round((seconds[i] / total) * 100)}%</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

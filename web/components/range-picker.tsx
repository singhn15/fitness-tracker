import { Chips } from "@/components/ui";
import { bucketsFor, RANGES, type Bucket, type RangeKey, type Span } from "@/lib/series";

const BUCKETS: Record<Bucket, string> = { day: "Daily", week: "Weekly", month: "Monthly" };
const ORDER: Bucket[] = ["day", "week", "month"];

/** `keep` holds other query values that should survive a change of range. */
export function RangePicker({ period, keep = {} }: { period: Span; keep?: Record<string, string> }) {
  const groupings = ORDER.filter((b) => bucketsFor(period.key).includes(b));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {groupings.length > 1 && (
        <Chips label="Group by" boxed items={groupings.map((b) => ({
          key: b, label: BUCKETS[b], active: b === period.bucket, query: { ...keep, range: period.key, by: b },
        }))} />
      )}
      <Chips label="Date range" boxed items={(Object.keys(RANGES) as RangeKey[]).map((key) => ({
        key, label: RANGES[key].label, active: key === period.key,
        query: { ...keep, range: key, ...(period.chosen && bucketsFor(key).includes(period.chosen) ? { by: period.chosen } : {}) },
      }))} />
    </div>
  );
}

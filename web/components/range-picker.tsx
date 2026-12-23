import Link from "next/link";
import { RANGES, type RangeKey } from "@/lib/series";

export function RangePicker({ current }: { current: RangeKey }) {
  return (
    <nav aria-label="Date range" className="flex gap-1 rounded-xl border border-line bg-card p-1 text-sm">
      {Object.entries(RANGES).map(([key, { label }]) => (
        <Link key={key} href={{ query: { range: key } }} scroll={false} aria-current={key === current ? "true" : undefined}
          className={`rounded-lg px-3 py-1.5 whitespace-nowrap transition-colors ${key === current ? "bg-raised text-ink" : "text-sub hover:text-ink"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

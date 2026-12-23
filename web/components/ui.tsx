import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-card p-5 ${className}`}>{children}</section>
  );
}

export function CardTitle({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <div className="mb-4">
      <h2 className="text-[15px] font-medium">{children}</h2>
      {note && <p className="mt-0.5 text-sm text-sub">{note}</p>}
    </div>
  );
}

export function PageHeader({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {note && <p className="mt-1 text-sm text-sub">{note}</p>}
      </div>
      {children}
    </header>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-sm text-sub">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      {note && <div className="mt-1 text-sm text-sub">{note}</div>}
    </div>
  );
}

/** Change against an earlier period. Color says whether it is good; the arrow says which way. */
export function Delta({ text, change, better, against }: {
  text: string; change: number; better: "up" | "down" | null; against: string;
}) {
  const Icon = change === 0 ? Minus : change > 0 ? ArrowUp : ArrowDown;
  const good = better && change !== 0 ? (change > 0) === (better === "up") : null;
  const color = good === null ? "text-sub" : good ? "text-good-text" : "text-bad-text";
  return (
    <span className="inline-flex items-center gap-1 text-sm text-sub">
      <span className={`inline-flex items-center gap-0.5 font-medium ${color}`}>
        <Icon size={14} aria-hidden />
        <span className="sr-only">{change > 0 ? "up" : change < 0 ? "down" : "no change"}</span>
        {text}
      </span>
      {against}
    </span>
  );
}

export function Meter({ value, max, label, color = "var(--color-blue)" }: {
  value: number; max: number; label: string; color?: string;
}) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div
      role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(Math.min(value, max))}
      className="h-1.5 overflow-hidden rounded-full"
      style={{ background: `color-mix(in oklab, ${color} 20%, var(--color-card))` }}
    >
      <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: color }} />
    </div>
  );
}

export type Segment = { label: string; value: number; color: string; text: string };

/** One whole split into parts. Drop the legend only when the numbers are listed right beside it. */
export function SegmentBar({ parts, label, legend = true }: { parts: Segment[]; label: string; legend?: boolean }) {
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((sum, p) => sum + p.value, 0);
  if (!total) return null;
  return (
    <div>
      <div className="flex h-2 gap-0.5" role="img"
        aria-label={`${label}: ${shown.map((p) => `${p.label} ${p.text}`).join(", ")}`}>
        {shown.map((p) => (
          <div key={p.label} className="rounded-full" style={{ flex: `${p.value} 0 0`, background: p.color }} />
        ))}
      </div>
      {legend && <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: p.color }} aria-hidden />
            <span className="text-sub">{p.label}</span>
            <span className="font-medium">{p.text}</span>
            <span className="text-sub">{Math.round((p.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>}
    </div>
  );
}

export type Chip = { key: string; label: string; active: boolean; query: Record<string, string> };

/** A row of options that live in the URL. `boxed` marks a page-level control. */
export function Chips({ label, items, boxed }: { label: string; items: Chip[]; boxed?: boolean }) {
  return (
    <nav aria-label={label} className={`flex flex-wrap gap-1 text-sm ${boxed ? "rounded-xl border border-line bg-card p-1" : ""}`}>
      {items.map((i) => (
        <Link key={i.key} href={{ query: i.query }} scroll={false} aria-current={i.active ? "true" : undefined}
          className={`rounded-lg px-3 py-1.5 whitespace-nowrap transition-colors ${i.active ? "bg-raised text-ink" : "text-sub hover:text-ink"}`}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-sub">{children}</p>;
}

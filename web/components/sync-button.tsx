"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { syncNow } from "@/app/actions";
import type { SyncState } from "@/lib/data";

function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} hr ago` : `${Math.round(hours / 24)} days ago`;
}

export function SyncButton({ state }: { state: SyncState | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick);
    const timer = setInterval(tick, 60_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [state]);

  const problem = error ?? (state && !state.ok ? state.error : null);
  const stale = !!state && now !== null && now - new Date(state.finished_at).getTime() > 36 * 3_600_000;
  return (
    <div className="flex items-center gap-3 text-sm md:block">
      <button type="button" disabled={pending} onClick={() => start(async () => setError(await syncNow()))}
        className="flex shrink-0 items-center gap-2 rounded-xl border border-line px-3 py-2 transition-colors hover:bg-raised disabled:opacity-60 md:w-full">
        <RefreshCw size={15} aria-hidden className={pending ? "motion-safe:animate-spin" : ""} />
        {pending ? "Syncing…" : "Sync now"}
      </button>
      <div aria-live="polite" className="min-w-0 px-1 text-xs text-sub md:mt-2">
        {problem ? (
          <span className="flex gap-1.5 text-warn"><TriangleAlert size={14} aria-hidden className="mt-px shrink-0" />
            <span className="break-words">Last sync failed: {problem}</span></span>
        ) : state && now !== null && (
          <span className={stale ? "text-warn" : ""}>Updated {ago(state.finished_at, now)}</span>
        )}
      </div>
    </div>
  );
}

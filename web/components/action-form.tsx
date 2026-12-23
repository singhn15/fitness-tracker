"use client";

import { useActionState, type ReactNode } from "react";

export const FIELD = "w-full rounded-lg border border-line bg-page px-3 py-2 text-sm";

/** A form whose server action returns an error message, or null when it worked. */
export function ActionForm({ action, submit, busy = "Saving…", children, className = "" }: {
  action: (previous: string | null, form: FormData) => Promise<string | null>;
  submit: string; busy?: string; children: ReactNode; className?: string;
}) {
  const [error, run, pending] = useActionState(action, null);
  return (
    <form action={run} className={className}>
      {children}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="shrink-0 rounded-xl border border-line px-3 py-2 text-sm transition-colors hover:bg-raised disabled:opacity-60">
          {pending ? busy : submit}
        </button>
        <p aria-live="polite" className="text-sm text-bad-text">{error}</p>
      </div>
    </form>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm text-sub"><span className="mb-1 block">{label}</span>{children}</label>;
}

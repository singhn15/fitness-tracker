import { Check, CircleDashed, X } from "lucide-react";
import Link from "next/link";
import { setStrengthDone } from "@/app/actions";
import { showDate } from "@/lib/dates";
import type { StrengthDay } from "@/lib/plan";
import { strengthLevel } from "@/lib/strength";

const ICONS = {
  done: { icon: Check, color: "var(--color-good)", label: "Done" },
  missed: { icon: X, color: "var(--color-sub)", label: "Missed" },
  today: { icon: CircleDashed, color: "var(--color-blue)", label: "Today" },
  upcoming: { icon: CircleDashed, color: "var(--color-sub)", label: "To do" },
};

export function StrengthRow({ day, stage, today, actions }: { day: StrengthDay; stage: number; today: string; actions?: boolean }) {
  const { icon: Icon, color, label } = ICONS[day.status];
  const { about, exercises } = strengthLevel(stage);
  return (
    <li className="flex gap-3 py-4 first:pt-0 last:pb-0">
      <Icon size={18} className="mt-0.5 shrink-0" style={{ color }} aria-label={label} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="font-medium">Strength, about 20 minutes</span>
          <span className="text-sm text-sub">{showDate(day.date, "weekday")}, {showDate(day.date, "short")}</span>
        </div>
        <p className="mt-0.5 text-sm text-sub">
          {day.activityId ? <Link href={`/activities/${day.activityId}`} className="underline underline-offset-4 hover:text-ink">Done. See the activity</Link>
            : day.status === "done" ? "Done." : day.status === "missed" ? "Missed. Nothing to make up." : "After your run or later in the day. No equipment needed."}
        </p>
        {day.status !== "done" && (
          <details className="mt-1.5 text-sm">
            <summary className="cursor-pointer text-sub hover:text-ink">Exercises</summary>
            <p className="mt-2 text-sub">{about}</p>
            <ul className="mt-2 max-w-md divide-y divide-line">
              {exercises.map((e) => <li key={e.name} className="flex justify-between gap-4 py-1.5"><span>{e.name}</span><span className="text-right text-sub">{e.amount}</span></li>)}
            </ul>
            <p className="mt-2 text-sub">Muscles working hard is fine. Stop an exercise that causes sharp or joint pain.</p>
          </details>
        )}
        {actions && !day.activityId && day.date <= today && (
          <form action={setStrengthDone.bind(null, day.date, !day.byHand)} className="mt-2.5">
            <button className="rounded-lg border border-line px-2.5 py-1.5 text-sm text-sub transition-colors hover:bg-raised hover:text-ink">{day.byHand ? "Undo" : "Mark as done"}</button>
          </form>
        )}
      </div>
    </li>
  );
}

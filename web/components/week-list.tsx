import { ChevronDown } from "lucide-react";
import { Fragment } from "react";
import { StrengthRow } from "@/components/strength-row";
import { SessionRow, weekTotal } from "@/components/session-card";
import { addDays, showDate } from "@/lib/dates";
import { distanceUnit, type Units } from "@/lib/format";
import { ENOUGH, isOver, type Week } from "@/lib/plan";

function status(week: Week, units: Units): string {
  const unit = distanceUnit(units);
  const [done, target] = [weekTotal(week.doneM, units), weekTotal(week.targetM, units)];
  if (week.state === "past") return `${week.doneM >= ENOUGH * week.targetM ? (isOver(week) ? "Well over" : "Completed") : "Cut short"}, ${done} of ${target} ${unit}`;
  return week.state === "current" ? `This week, ${done} of ${target} ${unit}` : `${target} ${unit}`;
}

/** Every week of the plan. Open one to see its runs. */
export function WeekList({ weeks, floors, easySpeed, units, today }: { weeks: Week[]; floors: number[]; easySpeed: number; units: Units; today: string }) {
  return (
    <ul className="divide-y divide-line">
      {weeks.map((w, i) => (
        <li key={w.start}>
          <details className="group">
            <summary className="-mx-2 flex cursor-pointer list-none items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-raised [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
                <span className="block w-20 shrink-0 font-medium">Week {i + 1}</span>
                <span className="block text-sm text-sub">{showDate(w.start, "short")} to {showDate(addDays(w.start, 6), "short")}</span>
                {(w.easier || w.repeats) && (
                  <span className="block text-sm text-sub">{w.repeats ? "Adjusted, last week was cut short" : w.sessions.some((s) => s.kind === "check") ? "Easier week with a 5 km check" : "Easier week"}</span>
                )}
              </span>
              <span className="text-right text-sm tabular-nums">{status(w, units)}</span>
              <ChevronDown size={16} aria-hidden className="shrink-0 text-sub transition-transform group-open:rotate-180" />
            </summary>
            <ul className="mb-4 divide-y divide-line border-l border-line pt-1 pl-4 sm:ml-2 sm:pl-6">
              {w.sessions.map((s) => (
                <Fragment key={s.date}>
                  <SessionRow session={s} floors={floors} easySpeed={easySpeed} units={units} />
                  {w.strength.filter((d) => d.date === s.date).map((d) => <StrengthRow key={d.date} day={d} stage={w.stage} today={today} />)}
                </Fragment>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}

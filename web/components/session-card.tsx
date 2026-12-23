import { Check, CircleDashed, Minus, TriangleAlert, Wind, X } from "lucide-react";
import Link from "next/link";
import { changeDay } from "@/app/actions";
import { AirForRun } from "@/components/air";
import { showDate } from "@/lib/dates";
import { distance, distanceUnit, number, stopwatch, type Units } from "@/lib/format";
import { weekNotice, type Kind, type Session, type Status, type Week } from "@/lib/plan";

const KINDS: Record<Kind, string> = { easy: "Easy run", strides: "Easy run with sprints", long: "Long easy run", tempo: "Tempo run", intervals: "Intervals", check: "5 km check" };
const STATUS: Record<Status, { icon: typeof Check; color: string; label: string }> = {
  done: { icon: Check, color: "var(--color-good)", label: "Done" },
  partial: { icon: Minus, color: "var(--color-warn)", label: "Partly done" },
  missed: { icon: X, color: "var(--color-sub)", label: "Missed" },
  skipped: { icon: X, color: "var(--color-sub)", label: "Skipped" },
  today: { icon: CircleDashed, color: "var(--color-blue)", label: "Today" },
  upcoming: { icon: CircleDashed, color: "var(--color-sub)", label: "To do" },
};

/** What to do, in words. `floors` are the lowest heart rates of zones 1 to 5. */
export function guidance(session: Session, floors: number[], easySpeed: number): string {
  const minutes = Math.round(session.meters / easySpeed / 60 / 5) * 5;
  const easy = floors.length ? `below ${floors[2]} bpm (zones 1 and 2)` : "at a pace where you can talk";
  if (session.indoor) return `About ${minutes} minutes easy indoors: treadmill, bike, stairs or rower, ${easy}.`;
  const time = `About ${minutes} minutes, ${easy}. Walk whenever it climbs above that.`;
  if (session.kind === "tempo") return `${session.detail}${floors.length ? ` Hard means ${floors[2] + 5} to ${floors[3] + 5} bpm.` : ""}`;
  if (session.kind === "intervals") return `${session.detail}${floors.length ? ` Hard means above ${floors[3]} bpm.` : ""}`;
  if (session.kind === "check") return session.detail!;
  return session.detail ? `${time} ${session.detail}` : time;
}

export function sessionTitle(session: Session, units: Units): string {
  return session.indoor ? "Indoor session" : `${KINDS[session.kind]}, ${distance(session.meters, units)}`;
}

export function DayActions({ session }: { session: Session }) {
  const style = "inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-sm text-sub transition-colors hover:bg-raised hover:text-ink";
  if (session.status === "done" || session.status === "partial" || session.status === "missed") return null;
  const changed = session.indoor || session.status === "skipped";
  return (
    <div className="flex flex-wrap gap-2">
      {changed ? (
        <form action={changeDay.bind(null, session.date, null)}><button className={style}>Undo</button></form>
      ) : (
        <>
          <form action={changeDay.bind(null, session.date, "indoor")}><button className={style}><Wind size={14} aria-hidden />Bad air, go indoors</button></form>
          <form action={changeDay.bind(null, session.date, "skip")}><button className={style}>Skip</button></form>
        </>
      )}
    </div>
  );
}

export function SessionRow({ session, floors, easySpeed, units, actions }: {
  session: Session; floors: number[]; easySpeed: number; units: Units; actions?: boolean;
}) {
  const { icon: Icon, color, label } = STATUS[session.status];
  return (
    <li className="flex gap-3 py-4 first:pt-0 last:pb-0">
      <Icon size={18} className="mt-0.5 shrink-0" style={{ color }} aria-label={label} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="font-medium">{sessionTitle(session, units)}</span>
          <span className="text-sm text-sub">{showDate(session.date, "weekday")}, {showDate(session.date, "short")}</span>
        </div>
        <p className="mt-0.5 text-sm text-sub">
          {session.activityId ? <Link href={`/activities/${session.activityId}`} className="underline underline-offset-4 hover:text-ink">{label}{session.result ? `, 5 km in ${stopwatch(session.result)}` : ""}. See the activity</Link>
            : session.status === "missed" || session.status === "skipped" ? `${label}. Nothing to make up.`
              : guidance(session, floors, easySpeed)}
        </p>
        {session.status !== "done" && session.status !== "partial" && session.status !== "missed" && session.status !== "skipped" && !session.indoor && (
          <AirForRun date={session.date} minutes={session.meters / easySpeed / 60} />
        )}
        {actions && <div className="mt-2.5 empty:hidden"><DayActions session={session} /></div>}
      </div>
    </li>
  );
}

export function WeekNotice({ week, units }: { week: Week; units: Units }) {
  const kind = weekNotice(week);
  if (!kind) return null;
  const unit = distanceUnit(units);
  return (
    <p className="flex gap-2 text-sm">
      {kind === "over" ? <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-warn" /> : <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-good" />}
      <span>{kind === "over"
        ? <>You&apos;ve run {weekTotal(week.doneM, units)} {unit} against a plan of {weekTotal(week.targetM, units)}. <span className="text-sub">Extra distance won&apos;t move the plan along faster, and big jumps are how injuries start. Rest or walk for the remainder of the week.</span></>
        : <>You&apos;ve reached this week&apos;s distance. <span className="text-sub">Anything left is optional, so keep it short and easy.</span></>}</span>
    </p>
  );
}

export const weekTotal = (meters: number, units: Units) => number(meters / (units === "us" ? 1609.344 : 1000), 1);

import { ChevronLeft, ChevronRight, CircleCheck, Target } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { weekTotal } from "@/components/session-card";
import { Card, CardTitle, Delta, Empty, Meter, PageHeader, Stat } from "@/components/ui";
import { activities, bounds, days, easySpeed, planActivities, units as getUnits } from "@/lib/data";
import { addDays, eachDay, isDate, localToday, showDate, weekStart } from "@/lib/dates";
import { distanceUnit, show } from "@/lib/format";
import { TAGS } from "@/lib/notes";
import { buildPlan, ENOUGH, isOver, type Week } from "@/lib/plan";
import { readProfile } from "@/lib/profile";
import { reviewOf, reviewWeek, type Line } from "@/lib/review";

export const metadata: Metadata = { title: "Weekly review" };

export default async function ReviewPage({ searchParams }: PageProps<"/review">) {
  const { w } = await searchParams;
  const today = localToday();
  const { first } = bounds();
  const start = isDate(w) && w >= first && w <= today ? weekStart(w) : reviewWeek(today);
  const units = getUnits();
  const unit = distanceUnit(units);
  const unitM = units === "us" ? 1609.344 : 1000;
  const { plan, notes } = readProfile();
  const weeks = plan ? buildPlan(plan, planActivities(plan.start), today, unitM, easySpeed(today)) : [];
  const index = weeks.findIndex((x) => x.start === start);
  const week = weeks[index];
  const next = index >= 0 ? weeks[index + 1] : weeks.find((x) => x.start === addDays(start, 7));
  const end = addDays(start, 6);
  const review = reviewOf({
    start, today, days: days(addDays(start, -28), end), activities: activities(addDays(start, -28), end), notes, week, next, unitM, unit,
  });
  const done = activities(start, end);
  const noted = eachDay(start, end).filter((d) => notes[d]);

  return (
    <>
      <PageHeader title="Weekly review" note={`${showDate(start, "short")} to ${showDate(end)}${review.soFar ? ", so far" : ""}`}>
        <nav aria-label="Week" className="flex items-center gap-1 text-sm">
          <WeekLink date={addDays(start, -7) >= weekStart(first) ? addDays(start, -7) : null} label="Previous week"><ChevronLeft size={18} aria-hidden /></WeekLink>
          <WeekLink date={addDays(start, 7) <= today ? addDays(start, 7) : null} label="Next week"><ChevronRight size={18} aria-hidden /></WeekLink>
        </nav>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="relative overflow-hidden rounded-2xl border border-line bg-card p-6">
          <div aria-hidden className="pointer-events-none absolute -top-24 -left-24 size-80 rounded-full bg-blue opacity-[0.13] blur-3xl" />
          <div className="relative">
            <p className="flex items-center gap-2 text-sm text-sub"><Target size={16} aria-hidden className="text-blue" />{review.soFar ? "Focus for now" : "Focus for the week after"}</p>
            <h2 className="mt-2 text-xl font-semibold tracking-tight">{review.focus.title}</h2>
            <p className="mt-1.5 text-sub">{review.focus.detail}</p>
          </div>
        </section>
        <Card>
          <CardTitle>What went well</CardTitle>
          {review.good.length ? (
            <ul className="space-y-2.5">{review.good.map((g) => <li key={g} className="flex gap-2.5 text-sm"><CircleCheck size={17} aria-hidden className="mt-px shrink-0 text-good" />{g}</li>)}</ul>
          ) : <p className="text-sm text-sub">Nothing stood out against your usual weeks{review.soFar ? " yet" : ""}.</p>}
        </Card>
      </div>

      {week && <PlanCard week={week} next={next} unit={unit} units={units} />}

      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {review.lines.map((l) => <Card key={l.key}><Stat label={l.label} value={show(l.now, l.fmt)} note={<Change line={l} />} /></Card>)}
      </div>
      <p className="mt-3 px-1 text-sm text-sub">Compared with the average of the 4 weeks before.{review.soFar && " Totals are compared once the week is over."}</p>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardTitle>Activities</CardTitle>{done.length ? <ActivityList items={done} units={units} /> : <Empty>None recorded.</Empty>}</Card>
        <Card>
          <CardTitle>Day notes</CardTitle>
          {noted.length ? (
            <ul className="divide-y divide-line text-sm">
              {noted.map((d) => (
                <li key={d} className="py-2.5 first:pt-0 last:pb-0"><span className="text-sub">{showDate(d, "weekday")}</span> {notes[d].tags.map((t) => TAGS[t]).join(", ")}
                  {notes[d].text && <span className="block text-sub">{notes[d].text}</span>}</li>
              ))}
            </ul>
          ) : <p className="text-sm text-sub">None this week.</p>}
        </Card>
      </div>
    </>
  );
}

function Change({ line: { now, usual, better, fmt } }: { line: Line }) {
  if (now == null || usual == null) return null;
  const change = now - usual;
  const text = show(Math.abs(change), fmt);
  const flat = text === show(0, fmt);
  return <Delta change={flat ? 0 : change} better={better} against="vs usual" text={flat ? "Same" : text} />;
}

function PlanCard({ week, next, unit, units }: { week: Week; next?: Week; unit: string; units: "us" | "metric" }) {
  const enough = week.doneM >= ENOUGH * week.targetM;
  const verdict = week.state === "current" ? (enough ? "Enough to move on." : `${weekTotal(ENOUGH * week.targetM - week.doneM, units)} ${unit} more to move on.`)
    : isOver(week) ? "Well over the plan." : enough ? "Completed." : "Cut short.";
  const strength = week.strength.filter((s) => s.status === "done").length;
  return (
    <Card className="mt-4">
      <CardTitle note={`${verdict}${next ? ` The week after is ${weekTotal(next.targetM, units)} ${unit}${next.repeats ? ", adjusted because this one fell short" : next.easier ? ", an easier one" : ""}.` : ""}`}>
        Plan: {weekTotal(week.doneM, units)} of {weekTotal(week.targetM, units)} {unit}{week.strength.length > 0 && `, ${strength} of ${week.strength.length} strength`}
      </CardTitle>
      <Meter value={week.doneM} max={week.targetM} label="Distance against the plan" />
    </Card>
  );
}

function WeekLink({ date, label, children }: { date: string | null; label: string; children: React.ReactNode }) {
  const style = "rounded-lg border border-line p-1.5";
  return date ? (
    <Link href={{ query: { w: date } }} aria-label={label} className={`${style} text-sub transition-colors hover:bg-raised hover:text-ink`}>{children}</Link>
  ) : <span className={`${style} text-sub opacity-35`} aria-hidden>{children}</span>;
}

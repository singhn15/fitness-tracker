import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { logWeight, removeGoal, removeWeight, saveGoal, saveHeartRate, savePlan } from "@/app/actions";
import { ActionForm, Field, FIELD } from "@/components/action-form";
import { AirCard } from "@/components/air";
import { ChartCard, type Row } from "@/components/chart";
import { SessionRow, WeekNotice, weekTotal } from "@/components/session-card";
import { StrengthRow } from "@/components/strength-row";
import { WeekList } from "@/components/week-list";
import { ZoneTable } from "@/components/zone-table";
import { Card, CardTitle, Empty, Meter, PageHeader } from "@/components/ui";
import { easySpeed, goalHistory, goalNow, planActivities, units as getUnits, zoneFloors } from "@/lib/data";
import { addDays, eachDay, localToday, showDate } from "@/lib/dates";
import { distanceUnit, number, type Fmt, type Units } from "@/lib/format";
import { GOALS, goalText, milestone, progress, reached, toShown, type Goal, type GoalKey } from "@/lib/goals";
import { buildPlan, FOCUS, type PlanSettings } from "@/lib/plan";
import { readProfile } from "@/lib/profile";

export const metadata: Metadata = { title: "Plan" };

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default function PlanPage() {
  const today = localToday();
  const units = getUnits();
  const unit = distanceUnit(units);
  const unitM = units === "us" ? 1609.344 : 1000;
  const { goals, plan, maxHr, restingHr, weights, airQuality } = readProfile();
  const floors = zoneFloors();
  const speed = easySpeed(today);

  const weeks = plan ? buildPlan(plan, planActivities(plan.start), today, unitM, speed) : [];
  const shown = weeks.find((w) => w.state !== "past");
  const past = weeks.filter((w) => w.state === "past");
  const rows: Row[] = weeks.map((w) => ({
    date: w.start, done: w.state === "future" ? null : w.doneM / unitM, planned: w.targetM / unitM,
  }));
  const unused = (Object.keys(GOALS) as GoalKey[]).filter((k) => !goals.some((g) => g.key === k));
  const fmt: Fmt = { unit, digits: 1 };

  return (
    <>
      <PageHeader title="Plan" note="Where you're going, and what to run this week.">
        <Link href="/review" className="rounded-xl border border-line px-3 py-2 text-sm transition-colors hover:bg-raised">Weekly review</Link>
      </PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {!plan ? <Empty>No plan yet. Create one below.</Empty> : !shown ? (
            <Empty>You finished this plan. Create the next one below.</Empty>
          ) : (
            <>
              <CardTitle note={`${weekTotal(shown.doneM, units)} of ${weekTotal(shown.targetM, units)} ${unit} done.${shown.easier ? " An easier week, so your body can absorb the work." : ""}${shown.repeats ? " Adjusted because last week was cut short." : ""}`}>
                {shown.state === "current" ? "This week" : `Starts ${showDate(shown.start, "long")}`}, step {shown.stage + 1} of {plan.weeks}
              </CardTitle>
              <div className="mb-5"><Meter value={shown.doneM} max={shown.targetM} label="Distance done this week" /></div>
              <div className="mb-5 empty:hidden"><WeekNotice week={shown} units={units} /></div>
              <ul className="divide-y divide-line">
                {shown.sessions.map((s) => (
                  <Fragment key={s.date}>
                    <SessionRow session={s} floors={floors} easySpeed={speed} units={units} actions />
                    {shown.strength.filter((d) => d.date === s.date).map((d) => <StrengthRow key={d.date} day={d} stage={shown.stage} today={today} actions />)}
                  </Fragment>
                ))}
              </ul>
            </>
          )}
        </Card>
        <Card>
          <CardTitle>How it adapts</CardTitle>
          <ul className="space-y-3 text-sm text-sub">
            <li>Do most of a week and the next one steps up.</li>
            <li>Fall short and the week repeats. Miss it entirely and the plan steps back once.</li>
            <li>Going well over doesn&apos;t speed it up.</li>
            <li>Missed runs are never added on later.</li>
            <li>A run on a different day of the same week still counts.</li>
          </ul>
          <h3 className="mt-6 mb-2 text-sm font-medium">On polluted days</h3>
          <ul className="space-y-3 text-sm text-sub">
            <li>US AQI up to 100: run as planned.</li>
            <li>101 to 150: keep it short and easy, or go indoors.</li>
            <li>Over 150: go indoors or rest. An indoor session counts in full.</li>
          </ul>
        </Card>
      </div>

      {plan && weeks.length > 0 && (
        <ChartCard className="mt-4" title="The whole plan" x="week" height={240} rows={rows}
          note={`${FOCUS[plan.focus].label}: ${FOCUS[plan.focus].about}${plan.checks !== false ? " Every fourth week is easier and ends with a 5 km check." : ""} Ends ${showDate(addDays(weeks[weeks.length - 1].start, 6))} if every week goes to plan.${past.length ? ` ${past.filter((w) => w.doneM >= 0.75 * w.targetM).length} of ${past.length} past weeks completed.` : ""}`}
          series={[
            { key: "done", label: "Done", color: "var(--color-blue)", kind: "bar", fmt },
            { key: "planned", label: "Planned", color: "var(--color-orange)", kind: "line", fmt },
          ]} />
      )}

      {plan && weeks.length > 0 && (
        <Card className="mt-4">
          <CardTitle note="Open a week to see its runs. Later weeks shift if you repeat one.">Week by week</CardTitle>
          <WeekList weeks={weeks} floors={floors} easySpeed={speed} units={units} today={today} />
        </Card>
      )}

      <AirCard on={airQuality} today={today} />

      <h2 className="mt-10 mb-4 text-lg font-semibold tracking-tight">Goals</h2>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {goals.map((g) => <GoalCard key={g.key} goal={g} today={today} units={units} />)}
      </div>
      {goals.length === 0 && <Card><Empty>No goals yet. Add one below.</Empty></Card>}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Card>
            <details open={!plan || !shown}>
              <summary className="cursor-pointer text-[15px] font-medium">{plan ? "Create a new plan" : "Create a plan"}</summary>
              {plan && <p className="mt-2 text-sm text-sub">This replaces the current plan and starts next Monday.</p>}
              <PlanForm plan={plan} unit={unit} unitM={unitM} />
            </details>
          </Card>
          <Card>
            <div id="heart-rate" className="scroll-mt-8" />
            <CardTitle note="Sets your zones, relative effort and the plan's heart rates here. Your watch keeps its own.">Heart rate zones</CardTitle>
            <ActionForm action={saveHeartRate} submit="Save" busy="Recalculating…" className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Maximum"><input name="maxHr" type="number" required defaultValue={maxHr} className={FIELD} /></Field>
                <Field label="Resting"><input name="restingHr" type="number" required defaultValue={restingHr} className={FIELD} /></Field>
              </div>
            </ActionForm>
            <div className="mt-5 border-t border-line pt-2"><ZoneTable floors={floors} maxHr={maxHr} /></div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardTitle note="Garmin only lets apps read your data, so weigh-ins logged here stay here. Same time of day and similar clothes make them comparable.">Log your weight</CardTitle>
            <ActionForm action={logWeight} submit="Log weight" className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Date"><input name="date" type="date" required max={today} defaultValue={today} className={FIELD} /></Field>
                <Field label={units === "us" ? "Weight, lb" : "Weight, kg"}><input name="weight" type="number" step="0.1" required className={FIELD} /></Field>
              </div>
            </ActionForm>
            {weights.length > 0 && (
              <ul className="mt-4 divide-y divide-line border-t border-line text-sm">
                {weights.slice(-4).reverse().map((w) => (
                  <li key={w.date} className="flex items-center justify-between gap-3 py-2">
                    <span className="text-sub">{showDate(w.date)}</span>
                    <span className="flex items-center gap-3 tabular-nums">{goalText("weight", w.kg, units)}
                      <form action={removeWeight.bind(null, w.date)}><button className="text-sub hover:text-ink" aria-label={`Remove weigh-in from ${showDate(w.date)}`}>Remove</button></form></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        {unused.length > 0 && (
          <Card>
            <CardTitle>Add a goal</CardTitle>
            <ActionForm action={saveGoal} submit="Add goal" className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Track"><select name="key" className={FIELD}>{unused.map((k) => <option key={k} value={k}>{GOALS[k].label}</option>)}</select></Field>
                <Field label="Target"><input name="target" required placeholder="25:00 or 150" className={FIELD} /></Field>
              </div>
            </ActionForm>
          </Card>
        )}
        </div>
      </div>
    </>
  );
}

function PlanForm({ plan, unit, unitM }: { plan: PlanSettings | null; unit: string; unitM: number }) {
  const miles = (m: number | undefined, fallback: number) => (m ? Math.round((m / unitM) * 2) / 2 : fallback);
  return (
    <ActionForm action={savePlan} submit="Create plan" className="mt-4 space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select name="focus" defaultValue={plan?.focus ?? "rebuild"} className={FIELD}>
            {Object.entries(FOCUS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
          </select>
        </Field>
        <Field label="Weeks"><input name="weeks" type="number" min={4} max={24} required defaultValue={plan?.weeks ?? 12} className={FIELD} /></Field>
        <Field label="Runs a week">
          <select name="runs" defaultValue={plan?.runs ?? 3} className={FIELD}><option value={3}>3</option><option value={4}>4</option></select>
        </Field>
        <Field label="Long run on">
          <select name="longDay" defaultValue={plan?.longDay ?? 5} className={FIELD}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
        </Field>
        <Field label={`First week, ${unit}`}><input name="start" type="number" step="0.5" required defaultValue={miles(plan?.startM, 7)} className={FIELD} /></Field>
        <Field label={`Biggest week, ${unit}`}><input name="peak" type="number" step="0.5" required defaultValue={miles(plan?.peakM, 12)} className={FIELD} /></Field>
        <Field label="Strength sessions a week">
          <select name="strength" defaultValue={plan?.strength?.perWeek ?? 2} className={FIELD}><option value={0}>None</option><option value={1}>1</option><option value={2}>2</option></select>
        </Field>
        <label className="flex items-center gap-2 self-end py-2 text-sm">
          <input name="checks" type="checkbox" defaultChecked={plan?.checks !== false} className="size-4 accent-blue" />5 km check every 4 weeks
        </label>
      </div>
    </ActionForm>
  );
}

function GoalCard({ goal, today, units }: { goal: Goal; today: string; units: Units }) {
  const info = GOALS[goal.key];
  const { value, date } = goalNow(goal.key, today);
  const share = progress(goal, value);
  const next = milestone(goal, value, units);
  const isDone = reached(goal, value);
  const fmt: Fmt = info.kind === "time" ? { style: "pace" } : { digits: info.kind === "bpm" ? 0 : 1, unit: goalText(goal.key, 1, units).split(" ")[1] };
  const history = goalHistory(goal.key, today).map((p) => ({ date: p.date, value: p.value == null ? null : toShown(goal.key, p.value, units) }));
  const sparse = goal.key === "weight";
  const known = new Map(history.map((p) => [p.date, p.value]));
  const days = eachDay(`${addDays(today, -365).slice(0, 7)}-01`, today);
  const rows = (sparse ? days : days.filter((d) => d.endsWith("-01"))).map((d) => ({ date: d, value: known.get(d) ?? null }));
  const staleDays = date ? Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000) : 0;

  return (
    <ChartCard title={info.label} height={170} x={sparse ? "day" : "month"} rows={rows}
      reversed={info.kind === "time"} line={{ at: toShown(goal.key, goal.target, units), label: `Goal, ${goalText(goal.key, goal.target, units)}` }}
      series={[{ key: "value", label: info.kind === "time" ? "Best that month" : sparse ? "Weigh-in" : "Monthly average", color: "var(--color-blue)", kind: "line", sparse: true, fmt }]}
      headline={
        <div className="mt-1">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-2xl font-semibold tracking-tight">{goalText(goal.key, value, units)}</span>
            <span className="text-sm text-sub">{info.now}{date && `, ${showDate(date)}`}</span>
          </div>
          <div className="my-3 w-56 max-w-full"><Meter value={(share ?? 0) * 100} max={100} label={`${info.label} progress`} /></div>
          <p className="text-sm text-sub">
            {isDone ? <span className="inline-flex items-center gap-1.5 text-good-text"><CircleCheck size={15} aria-hidden />Goal reached</span>
              : value == null ? "Nothing measured recently, so progress can't be shown."
                : <>{number((share ?? 0) * 100)}% of the way since {showDate(goal.startDate, "short")}.{next != null && <> <span className="text-ink">Next: {goalText(goal.key, next, units)}.</span></>}</>}
            {goal.key === "weight" && staleDays > 30 && ` This weigh-in is ${staleDays} days old.`}
          </p>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-sub hover:text-ink">Edit goal</summary>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <ActionForm action={saveGoal} submit="Save" className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="key" value={goal.key} />
                <Field label="Target"><input name="target" required defaultValue={goalText(goal.key, goal.target, units)} className={`${FIELD} max-w-32`} /></Field>
              </ActionForm>
              <form action={removeGoal.bind(null, goal.key)}><button className="rounded-xl px-3 py-2 text-sm text-sub transition-colors hover:bg-raised hover:text-ink">Remove</button></form>
            </div>
          </details>
        </div>
      } />
  );
}

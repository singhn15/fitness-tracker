import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { AirForRun } from "@/components/air";
import { ActivityList } from "@/components/activity-list";
import { ChartCard } from "@/components/chart";
import { InsightRow } from "@/components/insight-row";
import { Ring } from "@/components/ring";
import { Card, CardTitle, Empty, Meter, PageHeader, SegmentBar, Stat } from "@/components/ui";
import { DayNotes, TagSeveralDays } from "@/components/day-notes";
import { tagDays } from "@/app/actions";
import { DayActions, guidance, sessionTitle, WeekNotice } from "@/components/session-card";
import { activities, bounds, day, days, easySpeed, insights, planActivities, units as getUnits, zoneFloors } from "@/lib/data";
import { all } from "@/lib/db";
import { addDays, isDate, localToday, showDate, weekday } from "@/lib/dates";
import { band, READINESS_PARTS, readinessReason, type ReadinessPart } from "@/lib/explain";
import { clock, hours, number } from "@/lib/format";
import { buildPlan, nextSession } from "@/lib/plan";
import { readProfile } from "@/lib/profile";

export default async function Today({ searchParams }: PageProps<"/">) {
  const { d } = await searchParams;
  const { first, last } = bounds();
  const date = isDate(d) && d >= first && d <= last ? d : last;
  const now = day(date);
  const units = getUnits();
  if (!now) return <Empty>No data for {showDate(date)}.</Empty>;

  const inProgress = date === localToday();
  const parts = { r_hrv: now.r_hrv, r_sleep: now.r_sleep, r_rhr: now.r_rhr, r_load: now.r_load };
  const state = now.readiness == null ? null : band(now.readiness);
  const evidence: Record<ReadinessPart, string> = {
    r_hrv: now.hrv == null ? "Not measured" : `${number(now.hrv)} ms, usually ${number(now.hrv_base ?? now.hrv)}`,
    r_sleep: now.sleep_s == null ? "Not measured" : `${hours(now.sleep_s / 3600)} of ${hours((now.sleep_need_min ?? 480) / 60)} needed`,
    r_rhr: now.rhr == null ? "Not measured" : `${number(now.rhr)} bpm, usually ${number(now.rhr_base ?? now.rhr)}`,
    r_load: now.form == null ? "Not enough history" : now.form < 0 ? "More tired than usual" : "Well rested",
  };

  const { plan, notes } = readProfile();
  const speed = easySpeed(date);
  const weeks = plan && date === last ? buildPlan(plan, planActivities(plan.start), localToday(), units === "us" ? 1609.344 : 1000, speed) : [];
  const next = nextSession(weeks, localToday());
  const thisWeek = weeks.find((w) => w.state === "current");
  const reviewReady = weekday(localToday()) === 0 || weekday(localToday()) === 6; // Monday and Sunday
  const strengthToday = thisWeek?.strength.some((d) => d.status === "today");

  const strip = days(addDays(date, -13), date);
  const week = strip.slice(-7);
  const intensity = week.reduce((sum, r) => sum + (r.moderate_min ?? 0) + 2 * (r.vigorous_min ?? 0), 0);
  const heart = all<{ minute: number; bpm: number }>("SELECT minute, bpm FROM intraday_hr WHERE date = ? ORDER BY minute", date);
  const heartRows = Array.from({ length: 288 }, (_, i) => {
    const slot = heart.filter((h) => Math.floor(h.minute / 5) === i);
    return { date: String(i * 5), bpm: slot.length ? Math.round(slot.reduce((s, h) => s + h.bpm, 0) / slot.length) : null };
  });
  const todays = activities(date, date);
  const slot = (minutes: number) => String(Math.min(1435, Math.floor(minutes / 5) * 5));
  const spans = todays.map((a) => {
    const [h, m] = a.start_local.slice(11, 16).split(":").map(Number);
    return { from: slot(h * 60 + m), to: slot(h * 60 + m + a.duration_s / 60), label: a.name ?? a.type };
  });
  // Multi-year comparisons barely change from day to day, so they stay on the Insights page.
  const current = date === last ? insights().filter((i) => !i.id.endsWith("-long")) : [];
  const found = [...current.filter((i) => i.tone !== "good").slice(0, 3), ...current.filter((i) => i.tone === "good").slice(0, 2)];
  const recent = activities(addDays(date, -60), date).slice(0, 5);

  return (
    <>
      <PageHeader title={showDate(date, "long")} note={inProgress ? "Day in progress" : undefined}>
        <nav aria-label="Day" className="flex items-center gap-1 text-sm">
          {date !== last && <Link href="/" className="mr-2 rounded-lg px-3 py-1.5 text-sub hover:text-ink">Latest</Link>}
          <DayLink date={date > first ? addDays(date, -1) : null} label="Previous day"><ChevronLeft size={18} aria-hidden /></DayLink>
          <DayLink date={date < last ? addDays(date, 1) : null} label="Next day"><ChevronRight size={18} aria-hidden /></DayLink>
        </nav>
      </PageHeader>

      {date === last && reviewReady && (
        <Link href="/review" className="mb-4 flex items-center justify-between gap-4 rounded-2xl border border-line bg-card px-5 py-4 transition-colors hover:bg-raised">
          <span><span className="block font-medium">Your weekly review is ready</span><span className="block text-sm text-sub">What you did, what changed, and one thing to focus on</span></span>
          <ChevronRight size={18} aria-hidden className="shrink-0 text-sub" />
        </Link>
      )}

      {next && plan && (
        <Card className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <p className="text-sm text-sub">{next.date === date ? "Today" : showDate(next.date, "long")}</p>
              <p className="mt-0.5 font-medium">{sessionTitle(next, units)}</p>
              <p className="mt-0.5 text-sm text-sub">{guidance(next, zoneFloors(), speed)}</p>
              {strengthToday && <p className="mt-1.5 text-sm">Strength is on for today too. <span className="text-sub">About 20 minutes, no equipment.</span></p>}
              {!next.indoor && <AirForRun date={next.date} minutes={next.meters / speed / 60} orToday />}
              {next.date === date && now.readiness != null && now.readiness < 40 && !next.indoor && (
                <p className="mt-1.5 text-sm">Your readiness is low. Moving this to another day this week still counts.</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <DayActions session={next} />
              <Link href="/plan" className="px-2 text-sm text-sub underline-offset-4 hover:text-ink hover:underline">Full plan</Link>
            </div>
          </div>
          {thisWeek && <div className="mt-4 border-t border-line pt-4 empty:hidden"><WeekNotice week={thisWeek} units={units} /></div>}
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
        <section className="relative flex-1 overflow-hidden rounded-2xl border border-line bg-card p-6">
          {state && (
            <div aria-hidden className="pointer-events-none absolute -top-24 -left-24 size-96 rounded-full opacity-[0.13] blur-3xl"
              style={{ background: state.color }} />
          )}
          {state && now.readiness != null ? (
            <div className="relative flex flex-col items-center gap-8 sm:flex-row">
              <Ring score={now.readiness} color={state.color} label={state.label} />
              <div className="w-full min-w-0 flex-1">
                <p className="text-lg font-medium text-balance">{readinessReason(parts)}</p>
                <p className="mt-1 text-sub">{state.advice}</p>
                <dl className="mt-5 space-y-3">
                  {(Object.keys(READINESS_PARTS) as ReadinessPart[]).map((key) => {
                    const score = parts[key];
                    return (
                      <div key={key}>
                        <div className="mb-1.5 flex justify-between gap-3 text-sm">
                          <dt>{READINESS_PARTS[key].label}</dt>
                          <dd className="text-right text-sub">{evidence[key]}</dd>
                        </div>
                        <Meter value={score ?? 0} max={100} label={`${READINESS_PARTS[key].label} score`}
                          color={score == null ? "var(--color-gray)" : band(score).color} />
                      </div>
                    );
                  })}
                </dl>
              </div>
            </div>
          ) : (
            <Empty>Readiness needs last night&apos;s sleep and HRV. Sync your watch, then press Sync now.</Empty>
          )}
          <details className="relative mt-5 text-sm text-sub">
            <summary className="cursor-pointer hover:text-ink">How this score works</summary>
            <ul className="mt-3 space-y-2">
              {Object.values(READINESS_PARTS).map((p) => (
                <li key={p.label}><span className="text-ink">{p.label}, {p.weight}%.</span> {p.how}</li>
              ))}
              <li>If something wasn&apos;t measured, the rest are reweighted. This is a guide, not medical advice.</li>
            </ul>
          </details>
        </section>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Card>
          <Stat label="Body Battery" value={now.bb_latest == null ? "–" : number(now.bb_latest)}
            note={now.bb_max == null ? null : `High ${number(now.bb_max)}, low ${number(now.bb_min ?? 0)}`} />
        </Card>
        <Card>
          <Stat label={inProgress ? "Calories so far" : "Calories"} value={now.cal_total == null ? "–" : number(now.cal_total)}
            note={now.cal_active == null ? null : `${number(now.cal_active)} active`} />
        </Card>
        <Card>
          <Stat label={inProgress ? "Steps so far" : "Steps"} value={now.steps == null ? "–" : number(now.steps)}
            note={now.step_goal ? `Goal ${number(now.step_goal)}` : null} />
          {now.step_goal != null && <div className="mt-3"><Meter value={now.steps ?? 0} max={now.step_goal} label="Steps toward goal" /></div>}
        </Card>
        <Card>
          <Stat label="Intensity, 7 days" value={`${number(intensity)} min`} note="Guideline 150" />
          <div className="mt-3"><Meter value={intensity} max={150} label="Intensity minutes toward 150" /></div>
        </Card>
      </div>
        </div>

        <Card>
          <CardTitle>What stands out</CardTitle>
          {found.length ? (
            <ul className="divide-y divide-line">{found.map((i) => <InsightRow key={i.id} insight={i} />)}</ul>
          ) : (
            <p className="text-sm text-sub">{date === last ? "Nothing unusual right now." : "Shown for the latest day only."}</p>
          )}
          <div className="mt-4 flex gap-5 text-sm text-sub">
            <Link href="/insights" className="underline-offset-4 hover:text-ink hover:underline">All insights</Link>
            <Link href="/review" className="underline-offset-4 hover:text-ink hover:underline">Weekly review</Link>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle note={now.bed_min != null && now.wake_min != null ? `${clock(now.bed_min)} to ${clock(now.wake_min)}` : undefined}>Last night</CardTitle>
          {now.sleep_s ? (
            <>
              <div className="mb-6 flex flex-wrap gap-x-10 gap-y-4">
                <Stat label="Asleep" value={hours(now.sleep_s / 3600)} />
                <Stat label="Sleep score" value={now.sleep_score == null ? "–" : number(now.sleep_score)} />
                <Stat label="HRV" value={now.hrv == null ? "–" : `${number(now.hrv)} ms`}
                  note={now.hrv_low != null && now.hrv_high != null ? `Balanced range ${number(now.hrv_low)} to ${number(now.hrv_high)}` : null} />
              </div>
              <SegmentBar label="Sleep stages" parts={[
                { label: "Deep", value: now.deep_s ?? 0, color: "var(--color-violet)", text: hours((now.deep_s ?? 0) / 3600) },
                { label: "REM", value: now.rem_s ?? 0, color: "var(--color-aqua)", text: hours((now.rem_s ?? 0) / 3600) },
                { label: "Light", value: now.light_s ?? 0, color: "var(--color-blue)", text: hours((now.light_s ?? 0) / 3600) },
                { label: "Awake", value: now.awake_s ?? 0, color: "var(--color-yellow)", text: hours((now.awake_s ?? 0) / 3600) },
              ]} />
            </>
          ) : <Empty>No sleep recorded.</Empty>}
        </Card>
        {heart.length ? (
          <ChartCard title="Heart rate" x="minute" height={190}
            note={`Resting ${now.rhr == null ? "–" : `${number(now.rhr)} bpm`}${spans.length ? ". Shaded: workouts" : ""}`}
            rows={heartRows} spans={spans}
            series={[{ key: "bpm", label: "Heart rate", color: "var(--color-blue)", kind: "area", fmt: { unit: "bpm" } }]} />
        ) : (
          <Card><CardTitle>Heart rate</CardTitle><Empty>Minute-by-minute heart rate is kept from the last two weeks onward.</Empty></Card>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard title="Training load, 14 days" height={330}
          rows={strip.map((r) => ({ date: r.date, load: r.load ?? 0 }))}
          series={[{ key: "load", label: "Load", color: "var(--color-blue)", kind: "bar", fmt: {} }]} />
        <Card>
          <CardTitle>Recent activities</CardTitle>
          {recent.length ? <ActivityList items={recent} units={units} /> : <Empty>None in the last 60 days.</Empty>}
        </Card>
      </div>

      <Card className="mt-4">
        <CardTitle note="Tag what might explain the numbers. Insights compares the nights after tagged days with your normal ones.">Day notes</CardTitle>
        <DayNotes key={date} date={date} note={notes[date]} />
        <TagSeveralDays action={tagDays} date={localToday()} />
      </Card>
    </>
  );
}

function DayLink({ date, label, children }: { date: string | null; label: string; children: React.ReactNode }) {
  const style = "rounded-lg border border-line p-1.5";
  return date ? (
    <Link href={{ query: { d: date } }} aria-label={label} className={`${style} text-sub transition-colors hover:bg-raised hover:text-ink`}>{children}</Link>
  ) : <span className={`${style} text-sub opacity-35`} aria-hidden>{children}</span>;
}

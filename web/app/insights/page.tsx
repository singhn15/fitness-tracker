import type { Metadata } from "next";
import { InsightRow } from "@/components/insight-row";
import { Card, CardTitle, Empty, PageHeader } from "@/components/ui";
import { insights, noteEffects, payload } from "@/lib/data";
import { all } from "@/lib/db";
import { showDate } from "@/lib/dates";
import { describeLink, type Link } from "@/lib/explain";
import { number } from "@/lib/format";
import { describeEffect, NOTE_MIN_DAYS, TAGS, type Tag } from "@/lib/notes";
import { readProfile } from "@/lib/profile";

export const metadata: Metadata = { title: "Insights" };

type Component = { value: number; targetValue?: number; potentialAge?: number; priority?: number; lastMeasurementDate?: string };
type FitnessAge = { chronologicalAge: number; fitnessAge: number; achievableFitnessAge: number; components: Record<string, Component> };

const COMPONENTS: Record<string, { label: string; digits: number }> = {
  bmi: { label: "BMI", digits: 1 },
  bodyFat: { label: "Body fat", digits: 1 },
  vigorousDaysAvg: { label: "Days a week with vigorous activity", digits: 1 },
  vigorousMinutesAvg: { label: "Vigorous minutes a week", digits: 0 },
  rhr: { label: "Resting heart rate", digits: 0 },
};

export default function Insights() {
  const found = insights();
  const links = all<Link>("SELECT * FROM links ORDER BY solid DESC, abs(rho) DESC");
  const solid = links.filter((l) => l.solid);
  const unclear = links.filter((l) => !l.solid);
  const age = payload<FitnessAge>("fitness_age");
  const toImprove = found.filter((i) => i.tone !== "good");
  const good = found.filter((i) => i.tone === "good");
  const effects = Map.groupBy(noteEffects(), (e) => e.tag);
  const tagged = new Map<Tag, number>();
  for (const note of Object.values(readProfile().notes)) for (const t of note.tags) tagged.set(t, (tagged.get(t) ?? 0) + 1);
  const waiting = [...tagged].filter(([t]) => !effects.has(t));
  const levers = Object.entries(age?.components ?? {}).filter(([k, c]) => k in COMPONENTS && c.potentialAge && c.targetValue)
    .sort((a, b) => (a[1].priority ?? 9) - (b[1].priority ?? 9));

  return (
    <>
      <PageHeader title="Insights" note="What your own data says is working, and what isn't." />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card><CardTitle>Room to improve</CardTitle>
          {toImprove.length ? <ul className="divide-y divide-line">{toImprove.map((i) => <InsightRow key={i.id} insight={i} />)}</ul> : <Empty>Nothing flagged right now.</Empty>}
        </Card>
        <Card><CardTitle>Going well</CardTitle>
          {good.length ? <ul className="divide-y divide-line">{good.map((i) => <InsightRow key={i.id} insight={i} />)}</ul> : <Empty>No clear improvements in the last few weeks.</Empty>}
        </Card>
      </div>
      {age && (
        <Card className="mt-4">
          <CardTitle note={`Garmin's estimate. You are ${age.chronologicalAge}.`}>Fitness age {number(age.fitnessAge, 1)}</CardTitle>
          {levers.length > 0 && (
            <>
              <p className="mb-3 text-sm text-sub">What would lower it, by Garmin&apos;s priority. The lowest it thinks you can reach is {number(age.achievableFitnessAge, 1)}.</p>
              <ul className="divide-y divide-line">
                {levers.map(([key, c]) => (
                  <li key={key} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 text-sm">
                    <span>{COMPONENTS[key].label}
                      {c.lastMeasurementDate && <span className="text-sub"> (measured {showDate(c.lastMeasurementDate)})</span>}</span>
                    <span className="text-sub"><span className="font-medium text-ink">{number(c.value, COMPONENTS[key].digits)}</span> now, target {number(c.targetValue!, COMPONENTS[key].digits)}. Reaching it: fitness age {number(c.potentialAge!, 1)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}
      <Card className="mt-4">
        <CardTitle note="The night after each tagged day, against your recent norm">What your notes show</CardTitle>
        {effects.size > 0 && (
          <ul className="divide-y divide-line">
            {[...effects].map(([tag, rows]) => (
              <li key={tag} className="py-3 first:pt-0">
                <div className="font-medium">{TAGS[tag]} <span className="font-normal text-sub">({Math.max(...rows.map((r) => r.n))} nights)</span></div>
                <ul className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                  {rows.map((r) => {
                    const { label, text, good } = describeEffect(r);
                    return <li key={r.metric}><span className="text-sub">{label}</span> <span className={`font-medium ${r.clear ? (good ? "text-good-text" : "text-bad-text") : ""}`}>{text}</span>{!r.clear && <span className="text-sub"> (not certain yet)</span>}</li>;
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
        {waiting.length > 0 && <p className="mt-2 text-sm text-sub">Needs at least {NOTE_MIN_DAYS} nights with data: {waiting.map(([t, n]) => `${TAGS[t]} (${n} tagged)`).join(", ")}.</p>}
        {tagged.size === 0 && <p className="text-sm text-sub">Nothing tagged yet. Add notes at the bottom of Today; you can go back to past days too. A tag shows up here after {NOTE_MIN_DAYS} nights.</p>}
      </Card>
      <h2 className="mt-10 text-lg font-semibold tracking-tight">What moves the needle for you</h2>
      <p className="mt-1 mb-4 max-w-2xl text-sm text-sub">
        {links.length} questions tested against your full history. Each compares a day with your own previous 4 weeks, so seasons and long-term changes don&apos;t create false patterns. These are links, not proof of cause.
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{solid.map((l) => <LinkCard key={l.id} link={l} />)}</div>
      {unclear.length > 0 && (
        <Card className="mt-4"><CardTitle note="Tested, but any effect is too small or uncertain to act on">No clear pattern</CardTitle>
          <ul className="grid gap-x-8 gap-y-2 text-sm text-sub md:grid-cols-2">{unclear.map((l) => <li key={l.id}>{l.question}</li>)}</ul>
        </Card>
      )}
    </>
  );
}

function LinkCard({ link }: { link: Link }) {
  const { answer, strength, outcome, rows } = describeLink(link);
  const widest = Math.max(...rows.map((r) => Math.abs(r.value))) || 1;
  return (
    <Card className="flex flex-col">
      <h3 className="text-[15px] font-medium text-balance">{link.question}</h3>
      <p className="mt-1 text-sm text-sub"><span className="font-medium text-ink">{answer}.</span> {strength} link, {number(link.n)} days.</p>
      <div className="mt-auto pt-4">
        <p className="mb-2 text-sm text-sub">{outcome[0].toUpperCase() + outcome.slice(1)} vs your recent norm</p>
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.label} className="text-sm">
              <div className="mb-1 flex justify-between gap-3"><span className="text-sub">{r.label}</span><span className="font-medium tabular-nums">{r.text}</span></div>
              <div className="relative h-1.5" aria-hidden>
                <div className="absolute inset-y-0 left-1/2 w-px bg-line" />
                <div className={`absolute inset-y-0 ${r.value >= 0 ? "left-1/2 rounded-r-full bg-blue" : "right-1/2 rounded-l-full bg-orange"}`}
                  style={{ width: `${(Math.abs(r.value) / widest) * 50}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

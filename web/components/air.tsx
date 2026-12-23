import { MapPin, Wind } from "lucide-react";
import { Suspense } from "react";
import { setAirQuality } from "@/app/actions";
import { ChartCard } from "@/components/chart";
import { Card, CardTitle } from "@/components/ui";
import { airLevel, cleanest, forecastDays, worst } from "@/lib/air";
import { showDate } from "@/lib/dates";
import { airForecast } from "@/lib/forecast";
import { clock } from "@/lib/format";

const time = (hour: number) => clock(hour * 60).replace(":00", "");

/**
 * The best time for one run. Beyond the forecast it shows today's air if `orToday`, otherwise
 * nothing. Never holds up the page.
 */
export function AirForRun(props: { date: string; minutes: number; orToday?: boolean }) {
  return <Suspense><RunAir {...props} /></Suspense>;
}

async function RunAir({ date, minutes, orToday }: { date: string; minutes: number; orToday?: boolean }) {
  const forecast = await airForecast();
  if (!forecast) return null;
  const { hours, now, place } = forecast;
  const near = place ? ` near ${place}` : "";
  const best = cleanest(hours, date, minutes, now);
  if (!best) {
    const current = orToday && hours.find((h) => h.date === now.date && h.hour === now.hour);
    if (!current) return null;
    const level = airLevel(current.aqi);
    return (
      <p className="mt-1.5 flex gap-2 text-sm">
        <Wind size={15} aria-hidden className="mt-0.5 shrink-0" style={{ color: level.color }} />
        <span>Air right now{near}: AQI {current.aqi}, {level.label.toLowerCase()}. <span className="text-sub">{level.advice}</span></span>
      </p>
    );
  }
  const level = airLevel(best.aqi);
  return (
    <p className="mt-1.5 flex gap-2 text-sm">
      <Wind size={15} aria-hidden className="mt-0.5 shrink-0" style={{ color: level.color }} />
      <span>Cleanest air{near}: {time(best.from)} to {time(best.to)}, AQI about {best.aqi}. <span className="text-sub">{level.advice}</span></span>
    </p>
  );
}

export function AirCard({ on, today }: { on: boolean; today: string }) {
  if (!on) {
    return (
      <Card className="mt-4">
        <CardTitle note="Shows the cleanest hours to run. It sends your approximate location, rounded to about 10 km, to Open-Meteo.">Air quality is off</CardTitle>
        <form action={setAirQuality.bind(null, true)}><button className="rounded-xl border border-line px-3 py-2 text-sm transition-colors hover:bg-raised">Turn on</button></form>
      </Card>
    );
  }
  return <Suspense fallback={<Card className="mt-4"><CardTitle note="Loading the forecast…">Air quality</CardTitle></Card>}><Forecast today={today} /></Suspense>;
}

async function Forecast({ today }: { today: string }) {
  const forecast = await airForecast();
  const off = <form action={setAirQuality.bind(null, false)}><button className="text-sm text-sub underline-offset-4 hover:text-ink hover:underline">Turn off</button></form>;
  if (!forecast) return <Card className="mt-4"><CardTitle note="The forecast isn't available right now. Try again in a few minutes.">Air quality</CardTitle>{off}</Card>;
  const { hours, now, place, asOf } = forecast;
  const current = hours.find((h) => h.date === now.date && h.hour === now.hour);
  const todays = hours.filter((h) => h.date === now.date);
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <ChartCard title="Air quality today" x="minute" height={240} zero
        headline={current && (
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
            <span className="text-2xl font-semibold tracking-tight">{current.aqi}</span>
            <span className="inline-flex items-center gap-2 text-sm text-sub"><span aria-hidden className="size-2 rounded-full" style={{ background: airLevel(current.aqi).color }} />{airLevel(current.aqi).label} now</span>
            {place && <span className="inline-flex items-center gap-1.5 text-sm"><MapPin size={14} aria-hidden className="text-sub" />Near {place}</span>}
          </div>
        )}
        note={`US AQI by the hour. The location is where your last GPS activity started (${showDate(asOf, "short")}), to within about 10 km. It moves when you record one somewhere else.`}
        line={{ at: 150, label: "Go indoors above 150" }}
        rows={todays.map((h) => ({ date: String(h.hour * 60), aqi: h.aqi }))}
        series={[{ key: "aqi", label: "AQI", color: "var(--color-blue)", kind: "area", fmt: {} }]} />
      <Card>
        <CardTitle note="Cleanest hour between 6 AM and 8 PM, and the worst to avoid">Best time to run</CardTitle>
        <ul className="divide-y divide-line text-sm">
          {forecastDays(now.date, 6).filter((d) => d === now.date || cleanest(hours, d, 60)).map((d) => {
            const best = cleanest(hours, d, 60, now);
            const peak = worst(hours, d);
            return (
              <li key={d} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                <span className="text-sub">{d === today ? "Today" : showDate(d, "weekday")}</span>
                {best ? (
                  <span className="flex items-center gap-2"><span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: airLevel(best.aqi).color }} />
                    <span><span className="font-medium">{time(best.from)}</span>, AQI {best.aqi} <span className="text-sub">{airLevel(best.aqi).label.toLowerCase()}</span></span></span>
                ) : <span className="text-sub">No daytime hours left</span>}
                {peak && <span className="text-right text-sub">{time(peak.hour)}: {peak.aqi}</span>}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-sub">
          This is a computer forecast for a wide area. In a valley or beside a road the air can be much worse, so check a nearby sensor when it matters.{" "}
          Data: <a href="https://open-meteo.com" target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-ink">Open-Meteo</a>, CAMS.
        </p>
        <div className="mt-3">{off}</div>
      </Card>
    </div>
  );
}

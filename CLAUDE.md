# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A personal, local-only dashboard over one person's Garmin data. Dark mode only.

## Commands

Ingestion, run from `ingest/` (Python 3.12+, uv):

```sh
uv run fitness sync            # fetch new data; the first run fetches all history (~2 min)
uv run fitness sync --full     # re-fetch all history
uv run fitness rebuild         # recompute derived tables from stored raw data, no API calls
uv run fitness status          # recent sync runs and row counts
uv run fitness schedule on     # launchd job, 4x a day (`off` removes it)
uv run pytest                  # one test: uv run pytest -k load_spike
uv run ruff check . && uv run ruff format .
```

Web, run from `web/` (Next.js 16, Node 24+ for built-in `node:sqlite`):

```sh
npm run dev                    # http://localhost:3000
npm run build && npm start
npm test                       # one test: npx vitest run -t "axis ticks"
npm run typecheck && npm run lint
```

`scripts/phone.sh on|off|status` runs a production build on port 3100 through launchd and shares it with the owner's
devices over Tailscale. Run `on` again to deploy code changes there. `scripts/backup.sh` backs up `data/profile.json`.

## Architecture

```
Garmin Personal API --> ingest/ (Python, the only writer) --> data/fitness.db + data/fit/*.zip --> web/ (read-only)
```

- **`raw` is the source of truth.** Garmin JSON is stored verbatim per endpoint and day (or activity id). Every
  other data table is dropped and rebuilt from it in one transaction at the end of each sync. To add a field or change
  a formula, edit `db.py` + `normalize.py` or `derive.py` and run `fitness rebuild`; no migration or re-fetch.
- **FIT recordings** (second-by-second originals) are downloaded once each to `data/fit/`. `tracks.py` boils each down to a
  summary cached in the `tracks` table, which survives a rebuild. If you change `tracks.summarize`, bump `VERSION`.
  Personal records, relative effort, zone times, efficiency, drift and route matching all come from these.
- **All analysis lives in `derive.py`** (fitness/fatigue, readiness, insights, correlations). The web app only reads and
  presents. `web/lib/explain.ts` describes the formulas to the user, so change the two together.
- **The user's own choices live in `data/profile.json`**, not the database: goals, plan settings, maximum and resting heart
  rate, typed weigh-ins, day notes and whether air quality is on. The web app writes it (`web/lib/profile.ts`); ingest reads the heart
  rates, weigh-ins and notes, so changing those triggers a rebuild. It exists nowhere else; `scripts/backup.sh` copies it.
- **The training plan is never stored.** `web/lib/plan.ts` recomputes it on each view from the settings plus what was
  actually run: a week done at 75% or more moves on, less repeats, under 25% steps back.
- **Day notes** are tags like "alcohol" (`web/lib/notes.ts`). `derive.note_rows` compares the night *after* each tagged day
  with normal ones, and only calls a difference clear with 10 or more nights and a wide margin.
- **The weekly review** (`web/lib/review.ts`) is worked out on view, in TypeScript rather than `derive.py`, because it needs
  the plan.
- **`web/lib/metrics.ts` defines each trend metric** (SQL expression, unit, which direction is good). Adding a trend
  is an entry there plus its key in `app/trends/page.tsx`.
- **All charts go through `web/components/chart.tsx`**, which supplies the tooltip, legend, axis and table view.
  Props cross the server/client boundary, so formatting is passed as a serializable `Fmt`, never a function.
- "Sync now" is a server action that runs the Python CLI. The web app never sees the API key.

## Things that are easy to get wrong

- A sleep, HRV or resting-HR row dated D belongs to the night that *ended* on D. "Effect of training on that night's
  sleep" is therefore a lag of 1 day.
- `bed_min`/`wake_min` are minutes relative to midnight of the wake-up date; 23:30 is -30. Garmin's `*Local`
  timestamps are wall-clock time encoded as if UTC.
- Today's row is partial. Metrics that build up through the day are marked `accumulates` and leave today out of trends.
- Missing means `None`/`null`, never 0. Garmin sends negative stress values for "not measured".
- Correlations are run on values minus the previous 28 days' mean, corrected for autocorrelation and multiple testing.
  Raw correlations here mostly reflect multi-year drift.
- Ski ascent includes lifts, so it is left out of climbing records.
- Garmin's own `fastestSplit_*` and `hrTimeInZone_*` fields exist only on newer activities, and its zone times use whatever
  zones were set at the time. Use the values computed from recordings instead: they cover all years and apply the
  current zones throughout. Zones here use heart-rate reserve (the `zones` table), not Garmin's share of maximum.
- Treadmill distance is an estimate, so indoor runs are left out of records, pace and efficiency.
- Open-Meteo's `us_aqi` averages 24 hours, which hides the clean midday. `lib/air.ts` works out AQI from hourly PM2.5.
- GPS jumps can fake a record; `tracks.repair` removes them.
- The database uses a rollback journal, not WAL: read-only opens can fail in WAL mode.
- `derived` has a row for every calendar day; `daily` only has days Garmin returned.

## Garmin Personal API

Response formats and limits are undocumented. Measured in December 2026:

- Days per request: daily summaries, HRV and VO2 max accept 366 (730 fails); sleep accepts 31 (90 fails); weight accepts
  730. An oversized range returns HTTP 400, and `Garmin.fetch_range` halves it.
- Activity pages: 200 works, 1000 returns HTTP 500.
- No retention limit found; data goes back to the account's first use in 2021.
- The key expires (30 days to 1 year, chosen at creation) and is read from `GARMIN_API_KEY` in the root `.env`. The SDK
  caches a 24-hour token in `~/.config/garmin/`.

## UI

`docs/ui-style-guide.md` describes the visual system and is shared with another project. Keep it in step with
`web/app/globals.css` and the shared components.

## Security

The web app makes one outside request, in `web/lib/forecast.ts`: air quality from Open-Meteo, for a position rounded to 0.1
degree, and only while the user has it turned on. Don't add others, or more precise data, without asking the user.

`.env` and `data/` are gitignored; `data/` holds health data, locations and routes' start points. The app has no login.
`web/lib/access.ts` decides who gets in: this machine, or the owner's own Tailscale account through Tailscale Serve. That
relies on the server listening on 127.0.0.1 only, since anything else could forge the identity header. Never use Tailscale
Funnel or a public host without adding real authentication.

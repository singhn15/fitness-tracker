# Fitness Tracker

A personal, local-only dashboard over one person's Garmin data. It syncs activities, sleep, heart rate, HRV, stress, weigh-ins and more from the Garmin Personal API into a local SQLite database, works out training metrics from them, and shows the result in a dark-mode web app.

Nothing leaves your machine except one request for air quality (see [Privacy and security](#privacy-and-security)).

## Contents

- [How it fits together](#how-it-fits-together)
- [Requirements](#requirements)
- [First-time setup](#first-time-setup)
- [Daily use](#daily-use)
- [Command reference](#command-reference)
- [Running the web app](#running-the-web-app)
- [Phone access over Tailscale](#phone-access-over-tailscale)
- [Testing and checks](#testing-and-checks)
- [Your data](#your-data)
- [Backup and restore](#backup-and-restore)
- [Privacy and security](#privacy-and-security)
- [Troubleshooting](#troubleshooting)
- [Project layout](#project-layout)
- [Further reading](#further-reading)

## How it fits together

```
Garmin Personal API --> ingest/ (Python, the only writer) --> data/fitness.db + data/fit/*.zip --> web/ (read-only)
```

- **`ingest/`** (Python) fetches data from Garmin, stores the raw responses, and rebuilds every derived table from them. It is the only thing that writes to the database.
- **`web/`** (Next.js) reads the database and shows it. It never talks to Garmin and never sees the API key. The one exception is "Sync now", which runs the Python CLI.
- **`data/profile.json`** holds your own choices: goals, plan settings, max and resting heart rate, weigh-ins, day notes, and whether air quality is on. The web app writes it. It exists nowhere else, so back it up (see [Backup and restore](#backup-and-restore)).

Raw Garmin JSON is the source of truth. If you change a formula or add a field, edit the code and run `uv run fitness rebuild`. No re-download is needed.

## Requirements

- **macOS.** Scheduled sync uses launchd, the phone sharing uses launchd and Tailscale, and backups go to iCloud Drive. The app itself should run anywhere, but the scripts assume a Mac.
- **Python 3.12+** and **[uv](https://docs.astral.sh/uv/)**
- **Node.js 24+** (the app uses the built-in `node:sqlite` module) and npm
- **A Garmin Personal API key.** Create one at <https://connect.garmin.com/app/settings/personalApiToken>. It expires after 30 days to 1 year, depending on what you chose when you made it.
- **Tailscale** (optional, only for using the dashboard on your phone)

## First-time setup

1. **Add your API key.** Copy the example file and fill it in:

   ```sh
   cp .env.example .env
   ```

   Set `GARMIN_API_KEY` in `.env`. This file is gitignored.

2. **Install the ingest dependencies:**

   ```sh
   cd ingest
   uv sync
   ```

3. **Fetch your history.** The first run downloads everything Garmin has for the account, which takes about 2 minutes:

   ```sh
   uv run fitness sync
   ```

   Downloaded recordings (FIT files) go to `data/fit/`. Each one is downloaded once and then kept.

4. **Install the web app dependencies:**

   ```sh
   cd ../web
   npm install
   ```

5. **Start the dashboard:**

   ```sh
   npm run dev
   ```

   Open <http://localhost:3000>.

6. **Optional: turn on automatic sync** (see [Daily use](#daily-use)).

## Daily use

You don't need to do anything day to day once automatic sync is on:

```sh
cd ingest
uv run fitness schedule on
```

This installs a launchd job that syncs four times a day, at **07:15, 12:15, 18:15 and 22:15**. If the Mac was asleep at one of those times, the sync runs when it wakes. Output goes to `data/sync.log`.

To stop it:

```sh
uv run fitness schedule off
```

You can also press **Sync now** in the web app, which runs the same sync.

To check that things are working:

```sh
uv run fitness status
```

This shows the last five sync runs and how many rows of each Garmin endpoint you have stored.

## Command reference

### Ingest (run from `ingest/`)

| Command | What it does |
| --- | --- |
| `uv run fitness sync` | Fetch new data from Garmin, then rebuild the derived tables. The first run fetches all history. |
| `uv run fitness sync --full` | Re-fetch all history, not just what's new. |
| `uv run fitness rebuild` | Recompute the derived tables from stored raw data. Makes no API calls. Run this after changing `db.py`, `normalize.py`, `derive.py` or `tracks.py`, or after editing `data/profile.json` by hand. |
| `uv run fitness status` | Show recent sync runs and row counts per endpoint. |
| `uv run fitness schedule on` | Install and start the automatic sync job (launchd). |
| `uv run fitness schedule off` | Remove the automatic sync job. |
| `uv run pytest` | Run the ingest tests. |
| `uv run ruff check . && uv run ruff format .` | Lint and format. |

Only one sync can run at a time. If one is already running, a second one exits with "another sync is already running".

### Web (run from `web/`)

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server at <http://localhost:3000>. |
| `npm run build` | Production build. |
| `npm start` | Run the production build at <http://127.0.0.1:3000>. |
| `npm test` | Run the web tests (Vitest). |
| `npm run typecheck` | Generate Next.js types and run the TypeScript compiler. |
| `npm run lint` | Run ESLint. |

### Scripts (run from the repo root)

| Command | What it does |
| --- | --- |
| `scripts/phone.sh on` | Build the app, run it in the background on port 3100, and share it with your Tailscale devices. |
| `scripts/phone.sh off` | Stop the background app and stop sharing it. |
| `scripts/phone.sh status` | Show whether the app is running and where it's shared. |
| `scripts/backup.sh` | Copy `data/profile.json` to iCloud Drive. |
| `scripts/backup.sh <folder>` | Copy it to a different folder. |

## Running the web app

For day-to-day development, use `npm run dev` in `web/`. It reloads when you change code.

To run the optimized build locally:

```sh
cd web
npm run build
npm start
```

Both bind to `127.0.0.1` only, so the app is reachable from this Mac and nowhere else.

## Phone access over Tailscale

`scripts/phone.sh` runs a production build in the background and shares it with your own devices through [Tailscale Serve](https://tailscale.com/kb/1242/tailscale-serve).

```sh
scripts/phone.sh on
```

- Run `on` again after you change code, so the background app picks up the new build.
- The first time, Tailscale may print a link to turn on HTTPS. Follow it, then run the command again.
- On the phone, open the address the script prints (`https://<this-mac>.<tailnet>.ts.net`).
- Only your own Tailscale account can open it, and only while this Mac is on, awake and online.
- Turn it off with `scripts/phone.sh off`.

**Never use `tailscale funnel` for this.** Funnel publishes the app to the public internet, and the app has no login.

## Testing and checks

Run these before committing changes:

```sh
# Ingest (from ingest/)
uv run pytest                    # all tests
uv run pytest -k load_spike      # one test by name
uv run ruff check . && uv run ruff format .

# Web (from web/)
npm test                         # all tests
npx vitest run -t "axis ticks"   # one test by name
npm run typecheck
npm run lint
```

The tests cover the ingest logic and the web's pure helpers (access control, air quality, the training plan, run grades, the weekly review, and others). They don't call Garmin.

## Your data

Everything the app stores is in `data/` at the repo root. The whole folder is gitignored, because it holds health data, your locations, and the start points of your routes.

| Path | What it is |
| --- | --- |
| `data/fitness.db` | SQLite database. Raw Garmin responses plus all derived tables. |
| `data/fit/` | Original FIT recordings (second-by-second), one file per activity. |
| `data/profile.json` | Your settings and choices. **This is the only copy of these.** |
| `data/sync.log` | Output from scheduled syncs. |
| `data/web.log` | Output from the phone-sharing app. |
| `.env` | Your Garmin API key (in the repo root, not `data/`). |

The database uses a rollback journal, not WAL mode. Don't open it with a tool that requires WAL, and don't copy it while a sync is running. Use `scripts/backup.sh` for your settings, and copy `data/` as a whole if you want a full backup.

## Backup and restore

`data/profile.json` can't be rebuilt from anything else, so back it up:

```sh
scripts/backup.sh
```

- Copies go to `~/Library/Mobile Documents/com~apple~CloudDocs/Fitness backup/` (iCloud Drive).
- Each run adds one dated copy and keeps the newest 30.
- Nothing is copied if the settings haven't changed since the last copy.

To restore, copy the copy you want over `data/profile.json`, then rebuild:

```sh
cp "<backup file>" data/profile.json
cd ingest && uv run fitness rebuild
```

## Privacy and security

- **Local only.** The app has no login of its own. Access is decided in `web/lib/access.ts`: this Mac, or your own Tailscale account through Tailscale Serve. That depends on the server listening on `127.0.0.1` only, so keep it that way.
- **One outside request.** The app asks Open-Meteo for air quality, for a location rounded to 0.1 degree, and only while you have air quality turned on. Nothing else goes out.
- **Secrets stay put.** `.env` holds the API key. The web app never reads it. Keep it out of version control.
- **Don't expose the app publicly.** Don't use Tailscale Funnel, and don't put the app behind a public host, unless you add real authentication first.

## Troubleshooting

**"GARMIN_API_KEY is not set"**
Add the key to `.env` in the repo root. The sync reads it from there.

**"Garmin rejected the API key (HTTP 401)" or "(HTTP 403)"**
The key has probably expired. Create a new one at the link in [Requirements](#requirements), replace the value in `.env`, and sync again.

**"another sync is already running"**
A sync is still running. Wait for it to finish, then try again. The lock is an OS file lock on `data/fitness.lock`, so it is released when the process exits, and the lock file itself being present is harmless.

**"Network error"**
Garmin couldn't be reached. Check your connection and run the sync again.

**Scheduled syncs aren't running**
Run `uv run fitness status` to see the last runs and their errors. Check `data/sync.log` for output. If the job is missing, run `uv run fitness schedule on` again.

**The dashboard looks wrong after a code change**
Run `uv run fitness rebuild` in `ingest/`. Derived tables are only recomputed during a sync or a rebuild, so a code change or a hand edit to `profile.json` doesn't show until then.

**`scripts/phone.sh on` says Tailscale isn't connected**
Open the Tailscale app, sign in, and check that MagicDNS is on in the [admin console](https://login.tailscale.com/admin/dns). Then run the command again.

**The phone app shows nothing or an error**
Check `data/web.log`. If the code has changed since the last `on`, run `scripts/phone.sh on` again.

**Need a clean start**
Back up `data/profile.json` first, since it can't be re-fetched. Then delete `data/fitness.db` and `data/fit/`, and run `uv run fitness sync --full` in `ingest/`. Everything else is downloaded again from Garmin, which takes a few minutes.

## Project layout

```
.
├── .env.example            template for the API key
├── CLAUDE.md               guidance for Claude Code working in this repo
├── docs/
│   └── ui-style-guide.md   visual system for the web app
├── scripts/
│   ├── backup.sh           back up profile.json to iCloud Drive
│   └── phone.sh            run and share the app over Tailscale
├── ingest/                 Python: sync, derive, CLI
│   ├── pyproject.toml
│   ├── src/fitness_ingest/
│   │   ├── cli.py          the `fitness` command
│   │   ├── sync.py         fetches from Garmin, stores raw data, rebuilds
│   │   ├── garmin.py       API client
│   │   ├── normalize.py    raw JSON -> tables
│   │   ├── derive.py       all analysis: fitness/fatigue, readiness, insights
│   │   ├── tracks.py       summarizes FIT recordings
│   │   ├── routes.py       route matching
│   │   ├── stats.py        statistics helpers
│   │   ├── db.py           schema and connection
│   │   └── config.py       paths and the API key
│   └── tests/
└── web/                    Next.js: the dashboard
    ├── app/                pages (dashboard, trends, running, plan, review, ...)
    ├── components/         shared UI, including the chart component
    └── lib/                data access, metrics, plan, grades, formatting
```

## Further reading

- **[CLAUDE.md](CLAUDE.md)** covers the architecture in detail, the Garmin quirks the code works around (time zones, sleep dates, missing values), and the rules for changing formulas. Read it before changing analysis code.
- **[docs/ui-style-guide.md](docs/ui-style-guide.md)** describes the visual system. Keep it in step with `web/app/globals.css`.
- **`web/lib/explain.ts`** describes the formulas to the user. Change it together with `derive.py`.
- **`web/lib/metrics.ts`** defines each trend metric. To add a trend, add an entry there and its key in `web/app/trends/page.tsx`.

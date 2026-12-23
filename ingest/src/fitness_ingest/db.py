"""SQLite schema.

`raw` holds Garmin's JSON verbatim and is the source of truth. Every other data table is
rebuilt from it by normalize.py and derive.py, so those can be changed without re-fetching.
"""

import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

DAILY_COLUMNS: dict[str, str] = {
    "steps": "INTEGER",
    "step_goal": "INTEGER",
    "distance_m": "REAL",
    "floors": "REAL",
    "cal_total": "REAL",
    "cal_active": "REAL",
    "rhr": "REAL",
    "hr_min": "REAL",
    "hr_max": "REAL",
    "moderate_min": "REAL",
    "vigorous_min": "REAL",
    "stress_avg": "REAL",
    "stress_max": "REAL",
    "stress_rest_s": "REAL",
    "stress_low_s": "REAL",
    "stress_medium_s": "REAL",
    "stress_high_s": "REAL",
    "bb_min": "REAL",
    "bb_max": "REAL",
    "bb_charged": "REAL",
    "bb_drained": "REAL",
    "bb_latest": "REAL",
    "resp_avg": "REAL",
    "sleep_s": "REAL",
    "nap_s": "REAL",
    "deep_s": "REAL",
    "light_s": "REAL",
    "rem_s": "REAL",
    "awake_s": "REAL",
    "sleep_score": "REAL",
    "sleep_need_min": "REAL",
    # Minutes relative to midnight of the wake-up date, so 23:30 is -30.
    "bed_min": "REAL",
    "wake_min": "REAL",
    "hrv": "REAL",
    "hrv_weekly": "REAL",
    "hrv_low": "REAL",
    "hrv_high": "REAL",
    "hrv_status": "TEXT",
    "vo2max_run": "REAL",
    "vo2max_bike": "REAL",
    "weight_kg": "REAL",
    "body_fat": "REAL",
}

ACTIVITY_COLUMNS: dict[str, str] = {
    "date": "TEXT NOT NULL",
    "start_local": "TEXT NOT NULL",
    "name": "TEXT",
    "type": "TEXT",
    "sport": "TEXT",
    "location": "TEXT",
    "distance_m": "REAL",
    "duration_s": "REAL",
    "moving_s": "REAL",
    "elevation_m": "REAL",
    "calories": "REAL",
    "avg_hr": "REAL",
    "max_hr": "REAL",
    "avg_speed": "REAL",
    "avg_power": "REAL",
    "norm_power": "REAL",
    "avg_cadence": "REAL",
    "load": "REAL",
    "te_aerobic": "REAL",
    "te_anaerobic": "REAL",
    "te_label": "TEXT",
    "bb_impact": "REAL",
    "z1_s": "REAL",
    "z2_s": "REAL",
    "z3_s": "REAL",
    "z4_s": "REAL",
    "z5_s": "REAL",
    "stride_m": "REAL",
    "contact_ms": "REAL",
    "oscillation_cm": "REAL",
    "vertical_ratio": "REAL",
    # From the FIT recording:
    "effort": "REAL",
    "per_beat_m": "REAL",
    "flat_speed": "REAL",
    "reference_speed": "REAL",
    "drift": "REAL",
    "route_id": "INTEGER",
}


def _cols(columns: dict[str, str]) -> str:
    return ", ".join(f"{name} {kind}" for name, kind in columns.items())


SCHEMA = """
CREATE TABLE IF NOT EXISTS raw (
    endpoint TEXT NOT NULL, key TEXT NOT NULL, payload TEXT NOT NULL,
    fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (endpoint, key)
);
-- Cached summaries of the FIT recordings in data/fit/; see tracks.py.
CREATE TABLE IF NOT EXISTS tracks (
    id INTEGER PRIMARY KEY, version INTEGER NOT NULL, summary TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_runs (
    id INTEGER PRIMARY KEY, mode TEXT NOT NULL,
    started_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT,
    status TEXT NOT NULL DEFAULT 'running', through_date TEXT, error TEXT
);
"""

# Dropped and recreated on every rebuild, so a column change needs no migration.
DERIVED_SCHEMA = f"""
DROP TABLE IF EXISTS daily;
CREATE TABLE daily (date TEXT PRIMARY KEY, {_cols(DAILY_COLUMNS)});
DROP TABLE IF EXISTS activities;
CREATE TABLE activities (id INTEGER PRIMARY KEY, {_cols(ACTIVITY_COLUMNS)});
CREATE INDEX activities_date ON activities(date);
DROP TABLE IF EXISTS records;
CREATE TABLE records (
    kind TEXT NOT NULL, rank INTEGER NOT NULL, label TEXT NOT NULL, value REAL NOT NULL,
    unit TEXT NOT NULL, activity_id INTEGER NOT NULL, date TEXT NOT NULL,
    PRIMARY KEY (kind, rank)
);
-- The zones in use: lowest heart rate of each.
DROP TABLE IF EXISTS zones;
CREATE TABLE zones (zone INTEGER PRIMARY KEY, floor INTEGER NOT NULL);
DROP TABLE IF EXISTS efforts;
CREATE TABLE efforts (
    activity_id INTEGER NOT NULL, distance TEXT NOT NULL, date TEXT NOT NULL,
    seconds REAL NOT NULL, PRIMARY KEY (activity_id, distance)
);
DROP TABLE IF EXISTS routes;
CREATE TABLE routes (
    id INTEGER PRIMARY KEY, sport TEXT NOT NULL, name TEXT, times INTEGER NOT NULL,
    distance_m REAL NOT NULL, first_date TEXT NOT NULL, last_date TEXT NOT NULL
);
DROP TABLE IF EXISTS intraday_hr;
CREATE TABLE intraday_hr (date TEXT NOT NULL, minute INTEGER NOT NULL, bpm INTEGER NOT NULL,
    PRIMARY KEY (date, minute)) WITHOUT ROWID;
DROP TABLE IF EXISTS derived;
CREATE TABLE derived (
    date TEXT PRIMARY KEY, load REAL NOT NULL, fitness REAL, fatigue REAL, form REAL,
    load_ratio REAL, readiness REAL, r_hrv REAL, r_sleep REAL, r_rhr REAL, r_load REAL,
    hrv_base REAL, hrv_z REAL, rhr_base REAL, rhr_z REAL, sleep_debt_h REAL
);
DROP TABLE IF EXISTS insights;
CREATE TABLE insights (
    id TEXT PRIMARY KEY, rank INTEGER NOT NULL, tone TEXT NOT NULL, title TEXT NOT NULL,
    detail TEXT NOT NULL, action TEXT, metric TEXT
);
-- How the night after a tagged day differs from the person's recent norm.
DROP TABLE IF EXISTS note_effects;
CREATE TABLE note_effects (
    tag TEXT NOT NULL, metric TEXT NOT NULL, n INTEGER NOT NULL, difference REAL NOT NULL,
    clear INTEGER NOT NULL, PRIMARY KEY (tag, metric)
);
DROP TABLE IF EXISTS links;
CREATE TABLE links (
    id TEXT PRIMARY KEY, x TEXT NOT NULL, y TEXT NOT NULL, lag INTEGER NOT NULL,
    expected INTEGER NOT NULL,
    question TEXT NOT NULL, n INTEGER NOT NULL, rho REAL NOT NULL, p REAL NOT NULL,
    solid INTEGER NOT NULL, low_mean REAL, high_mean REAL, low_cut REAL, high_cut REAL
);
"""


def connect(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if not path.exists():
        os.close(os.open(path, os.O_CREAT | os.O_WRONLY, 0o600))
    con = sqlite3.connect(path, timeout=30, isolation_level=None)
    con.row_factory = sqlite3.Row
    # Not WAL: a read-only reader (the web app) can fail to open a WAL database whose
    # side files are absent.
    con.execute("PRAGMA journal_mode=DELETE")
    con.executescript(SCHEMA)
    return con


@contextmanager
def transaction(con: sqlite3.Connection) -> Iterator[None]:
    con.execute("BEGIN IMMEDIATE")
    try:
        yield
        con.execute("COMMIT")
    except BaseException:
        con.execute("ROLLBACK")
        raise


def recreate_derived(con: sqlite3.Connection) -> None:
    # Not executescript(): that would commit the caller's transaction.
    for statement in DERIVED_SCHEMA.split(";"):
        if statement.strip():
            con.execute(statement)


def insert(con: sqlite3.Connection, table: str, rows: list[dict]) -> None:
    if not rows:
        return
    names = list(rows[0])
    marks = ", ".join(f":{n}" for n in names)
    con.executemany(f"INSERT INTO {table} ({', '.join(names)}) VALUES ({marks})", rows)

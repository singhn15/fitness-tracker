"""Pull Garmin data into the `raw` table, then rebuild everything derived from it."""

import fcntl
import json
import logging
import sqlite3
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from garmin_personal_api import HttpError

from . import config, db, derive, normalize, tracks
from .garmin import Garmin

log = logging.getLogger(__name__)

# Garmin revises recent days (late watch syncs, edited sleep), so always re-read a tail.
OVERLAP_DAYS = 7
ACTIVITY_OVERLAP_DAYS = 30
INTRADAY_DAYS = 14
EMPTY_WINDOWS_BEFORE_STOP = 2
MAX_YEARS = 20
ACTIVITY_PAGE = 200


@dataclass(frozen=True)
class RangeSource:
    endpoint: str
    method: str
    window: int  # days per request; measured limits are in CLAUDE.md
    rows: Callable[[Any], list[dict]]
    key: Callable[[dict], str | None]


def _vo2_date(row: dict) -> str | None:
    entry = row.get("generic") or row.get("cycling") or {}
    return entry.get("calendarDate")


SOURCES = (
    RangeSource(
        "daily",
        "get_daily_summaries",
        366,
        lambda p: (p or {}).get("data") or [],
        lambda r: r.get("calendarDate"),
    ),
    RangeSource(
        "hrv",
        "get_daily_hrv_summaries",
        366,
        lambda p: (p or {}).get("hrvSummaries") or [],
        lambda r: r.get("calendarDate"),
    ),
    RangeSource("vo2max", "get_daily_vo2_max", 366, lambda p: p or [], _vo2_date),
    RangeSource(
        "weight",
        "get_weight_measurements",
        366,
        lambda p: (p or {}).get("dailyWeightSummaries") or [],
        lambda r: r.get("summaryDate"),
    ),
    RangeSource(
        "sleep",
        "get_daily_sleep_summaries",
        28,
        lambda p: p or [],
        lambda r: r.get("calendarDate"),
    ),
)


def windows(start: date, end: date, days: int) -> Iterator[tuple[date, date]]:
    """Inclusive windows covering start..end, newest first."""
    while end >= start:
        first = max(start, end - timedelta(days=days - 1))
        yield first, end
        end = first - timedelta(days=1)


def store(con: sqlite3.Connection, endpoint: str, key: str, payload: Any) -> None:
    con.execute(
        "INSERT INTO raw (endpoint, key, payload) VALUES (?, ?, ?) "
        "ON CONFLICT (endpoint, key) DO UPDATE SET payload = excluded.payload, "
        "fetched_at = excluded.fetched_at",
        (endpoint, key, json.dumps(payload, separators=(",", ":"))),
    )


def pull_range(con, garmin: Garmin, source: RangeSource, start: date, end: date) -> int:
    count = 0
    for payload in garmin.fetch_range(source.method, start, end):
        with db.transaction(con):
            for row in source.rows(payload):
                key = source.key(row)
                if key:
                    store(con, source.endpoint, key, row)
                    count += 1
    return count


def find_history_start(con, garmin: Garmin, today: date) -> date:
    """Walk daily summaries backwards until Garmin has nothing more."""
    empty = 0
    source = SOURCES[0]
    for first, last in windows(today - timedelta(days=365 * MAX_YEARS), today, source.window):
        found = pull_range(con, garmin, source, first, last)
        log.info("daily %s..%s: %d days", first, last, found)
        empty = 0 if found else empty + 1
        if empty >= EMPTY_WINDOWS_BEFORE_STOP:
            break
    oldest = con.execute("SELECT min(key) FROM raw WHERE endpoint = 'daily'").fetchone()[0]
    return date.fromisoformat(oldest) if oldest else today


def pull_activities(con, garmin: Garmin, since: date | None) -> int:
    seen: set[str] = set()
    offset = 0
    filters = {"start_date": since} if since else {}
    while True:
        page = garmin.call("search_activities", start=offset, limit=ACTIVITY_PAGE, **filters)
        if not page:
            break
        with db.transaction(con):
            for row in page:
                seen.add(str(row["activityId"]))
                store(con, "activity", str(row["activityId"]), row)
        offset += ACTIVITY_PAGE
    # Mirror deletions made in Garmin Connect, within the span just listed. An empty listing
    # is left alone rather than treated as "everything was deleted".
    if seen:
        known = con.execute(
            "SELECT key FROM raw WHERE endpoint = 'activity' "
            "AND substr(json_extract(payload, '$.startTimeLocal'), 1, 10) >= ?",
            (since.isoformat() if since else "",),
        ).fetchall()
        gone = [(r["key"],) for r in known if r["key"] not in seen]
        con.executemany("DELETE FROM raw WHERE endpoint = 'activity' AND key = ?", gone)
    return len(seen)


def pull_snapshots(con, garmin: Garmin, today: date) -> None:
    """Endpoints that take one day per call, or none. Optional: a failure is not fatal."""
    calls: list[tuple[str, str, str, tuple]] = [
        ("hr_zones", "latest", "get_heart_rate_zones", ()),
        ("settings", "latest", "get_user_profile_settings", ()),
        ("fitness_age", "latest", "get_fitness_age", (today - timedelta(days=1),)),
    ]
    for back in range(INTRADAY_DAYS):
        day = today - timedelta(days=back)
        complete = con.execute(
            "SELECT 1 FROM raw WHERE endpoint = 'hr_day' AND key = ? "
            "AND date(fetched_at, 'localtime') > date(key, '+1 day')",
            (day.isoformat(),),
        ).fetchone()
        if not complete:
            calls.append(("hr_day", day.isoformat(), "get_daily_heart_rate", (day,)))
    for endpoint, key, method, args in calls:
        try:
            payload = garmin.call(method, *args)
        except HttpError as exc:
            log.warning("skipping %s %s: HTTP %s", endpoint, key, exc.status_code)
            continue
        if payload:
            store(con, endpoint, key, payload)


def pull_recordings(con, garmin: Garmin, folder: Path) -> int:
    """Download each activity's original file once. They never change, so none is re-fetched."""
    folder.mkdir(mode=0o700, exist_ok=True)
    have = {p.stem for p in folder.iterdir()}
    count = 0
    rows = con.execute(
        "SELECT key FROM raw WHERE endpoint = 'activity' "
        "ORDER BY json_extract(payload, '$.startTimeLocal') DESC"
    ).fetchall()
    for key in (r["key"] for r in rows if r["key"] not in have):
        try:
            data = garmin.call("download_activity", key)
        except HttpError as exc:
            if exc.status_code != 404:
                raise
            (folder / f"{key}.none").touch()  # entered by hand, so there is no recording
            continue
        partial = folder / f"{key}.part"
        partial.write_bytes(data)
        partial.rename(folder / f"{key}.zip")
        count += 1
        if count % 50 == 0:
            log.info("recordings: %d downloaded", count)
    return count


def rebuild(
    con: sqlite3.Connection, today: date | None = None, profile: dict | None = None
) -> None:
    with db.transaction(con):
        db.recreate_derived(con)
        normalize.run(con, profile)
        derive.run(con, today or date.today(), profile)


class AlreadyRunning(Exception):
    pass


def run(db_path: Path, make_garmin: Callable[[], Garmin], full: bool = False) -> dict[str, Any]:
    con = db.connect(db_path)
    with open(db_path.with_suffix(".lock"), "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise AlreadyRunning("another sync is already running") from exc

        last = con.execute(
            "SELECT max(through_date) FROM sync_runs WHERE status = 'ok'"
        ).fetchone()[0]
        full = full or last is None
        today = date.today()
        run_id = con.execute(
            "INSERT INTO sync_runs (mode) VALUES (?)", ("full" if full else "incremental",)
        ).lastrowid
        try:
            garmin = make_garmin()
            if full:
                start = find_history_start(con, garmin, today)
                activities_since = None
                sources = SOURCES[1:]
            else:
                start = date.fromisoformat(last) - timedelta(days=OVERLAP_DAYS)
                activities_since = date.fromisoformat(last) - timedelta(days=ACTIVITY_OVERLAP_DAYS)
                sources = SOURCES
            for source in sources:
                found = sum(
                    pull_range(con, garmin, source, a, b)
                    for a, b in windows(start, today, source.window)
                )
                log.info("%s since %s: %d rows", source.endpoint, start, found)
            log.info("activities: %d", pull_activities(con, garmin, activities_since))
            pull_snapshots(con, garmin, today)
            folder = db_path.parent / "fit"
            log.info("new recordings: %d", pull_recordings(con, garmin, folder))
            tracks.update(con, folder)
            rebuild(con, today, config.profile(db_path))
        except BaseException as exc:
            message = f"{type(exc).__name__}: {exc}"[:300]
            con.execute(
                "UPDATE sync_runs SET status = 'error', finished_at = datetime('now'), error = ? "
                "WHERE id = ?",
                (message, run_id),
            )
            raise
        con.execute(
            "UPDATE sync_runs SET status = 'ok', finished_at = datetime('now'), through_date = ? "
            "WHERE id = ?",
            (today.isoformat(), run_id),
        )
        return {"mode": "full" if full else "incremental", "since": start, "calls": garmin.calls}

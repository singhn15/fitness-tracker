"""raw JSON -> flat `daily`, `activities`, `records` and `intraday_hr` tables."""

import json
import sqlite3
from datetime import UTC, date, datetime
from typing import Any

from .db import ACTIVITY_COLUMNS, DAILY_COLUMNS, insert

SPORT_KEYWORDS = (
    ("run", "run"),
    ("cycling", "ride"),
    ("biking", "ride"),
    ("bike", "ride"),
    ("ride", "ride"),
    ("swim", "swim"),
    ("walk", "walk"),
    ("hik", "hike"),
    ("strength", "strength"),
    ("ski", "ski"),
)

# (raw field, sports it counts for, label, unit, best). Lifts inflate ski ascent, so no skiing
# in "Most climbing".
RECORDS = (
    ("fastestSplit_1000", ("run",), "Fastest 1 km", "s", min),
    ("fastestSplit_1609", ("run",), "Fastest mile", "s", min),
    ("fastestSplit_5000", ("run",), "Fastest 5 km", "s", min),
    ("fastestSplit_10000", ("run",), "Fastest 10 km", "s", min),
    ("distance", ("run",), "Longest run", "m", max),
    ("distance", ("ride",), "Longest ride", "m", max),
    ("distance", ("swim",), "Longest swim", "m", max),
    ("distance", ("hike",), "Longest hike", "m", max),
    ("elevationGain", ("run", "ride", "hike"), "Most climbing", "elev", max),
    ("activityTrainingLoad", None, "Biggest training load", "load", max),
)


def dig(obj: Any, *path: str) -> Any:
    for key in path:
        if not isinstance(obj, dict):
            return None
        obj = obj.get(key)
    return obj


def sport_of(type_key: str | None) -> str:
    for needle, sport in SPORT_KEYWORDS:
        if needle in (type_key or ""):
            return sport
    return "other"


def level(value: Any) -> Any:
    """Garmin uses negative numbers for "not measured" on 0-100 scales."""
    return value if isinstance(value, int | float) and value >= 0 else None


def clock_minutes(local_ms: int | None, day: str) -> float | None:
    """Garmin's *Local timestamps are wall-clock time encoded as if it were UTC."""
    if local_ms is None:
        return None
    midnight = datetime.combine(date.fromisoformat(day), datetime.min.time(), UTC)
    return (local_ms / 1000 - midnight.timestamp()) / 60


def from_daily(p: dict) -> dict:
    return {
        "steps": dig(p, "movement", "steps", "value"),
        "step_goal": dig(p, "movement", "steps", "goal"),
        "distance_m": dig(p, "movement", "steps", "distanceInMeters"),
        "floors": dig(p, "movement", "floorsAscended", "value"),
        "cal_total": dig(p, "calories", "burnedTotal"),
        "cal_active": dig(p, "calories", "burnedActive"),
        "rhr": dig(p, "heartRate", "restingValue") or None,
        "hr_min": dig(p, "heartRate", "minValue"),
        "hr_max": dig(p, "heartRate", "maxValue"),
        "moderate_min": dig(p, "intensityMinutes", "moderate"),
        "vigorous_min": dig(p, "intensityMinutes", "vigorous"),
        "stress_avg": level(dig(p, "stress", "avgLevel")),
        "stress_max": level(dig(p, "stress", "maxLevel")),
        "stress_rest_s": _seconds(dig(p, "stress", "restDurationInMillis")),
        "stress_low_s": _seconds(dig(p, "stress", "lowStressDurationInMillis")),
        "stress_medium_s": _seconds(dig(p, "stress", "mediumStressDurationInMillis")),
        "stress_high_s": _seconds(dig(p, "stress", "highStressDurationInMillis")),
        "bb_min": dig(p, "bodyBattery", "minValue"),
        "bb_max": dig(p, "bodyBattery", "maxValue"),
        "bb_charged": dig(p, "bodyBattery", "chargedValue"),
        "bb_drained": dig(p, "bodyBattery", "drainedValue"),
        "bb_latest": dig(p, "bodyBattery", "latestValue"),
        "resp_avg": level(dig(p, "respiration", "avgValue")),
    }


def _seconds(millis: float | None) -> float | None:
    return None if millis is None else millis / 1000


def from_sleep(p: dict) -> dict:
    if not p.get("sleepTimeSeconds"):
        return {}
    day = p["calendarDate"]
    return {
        "sleep_s": p["sleepTimeSeconds"],
        "nap_s": p.get("napTimeSeconds"),
        "deep_s": p.get("deepSleepSeconds"),
        "light_s": p.get("lightSleepSeconds"),
        "rem_s": p.get("remSleepSeconds"),
        "awake_s": p.get("awakeSleepSeconds"),
        "sleep_score": dig(p, "sleepScores", "overall", "value"),
        "sleep_need_min": dig(p, "sleepNeed", "actual"),
        "bed_min": clock_minutes(p.get("sleepStartTimestampLocal"), day),
        "wake_min": clock_minutes(p.get("sleepEndTimestampLocal"), day),
    }


def from_hrv(p: dict) -> dict:
    return {
        "hrv": p.get("lastNightAvg"),
        "hrv_weekly": p.get("weeklyAvg"),
        "hrv_low": dig(p, "baseline", "balancedLow"),
        "hrv_high": dig(p, "baseline", "balancedUpper"),
        "hrv_status": p.get("status"),
    }


def from_vo2max(p: dict) -> dict:
    def best(entry: dict | None) -> float | None:
        entry = entry or {}
        return entry.get("vo2MaxPreciseValue") or entry.get("vo2MaxValue")

    return {"vo2max_run": best(p.get("generic")), "vo2max_bike": best(p.get("cycling"))}


def from_weight(p: dict) -> dict:
    latest = p.get("latestWeight") or {}
    grams = latest.get("weight")
    return {"weight_kg": grams / 1000 if grams else None, "body_fat": latest.get("bodyFat")}


DAILY_SOURCES = {
    "daily": from_daily,
    "sleep": from_sleep,
    "hrv": from_hrv,
    "vo2max": from_vo2max,
    "weight": from_weight,
}


def activity_row(p: dict) -> dict:
    kind = dig(p, "activityType", "typeKey")
    return {
        "id": p["activityId"],
        "date": p["startTimeLocal"][:10],
        "start_local": p["startTimeLocal"],
        "name": p.get("activityName"),
        "type": kind,
        "sport": sport_of(kind),
        "location": p.get("locationName"),
        "distance_m": p.get("distance") or None,
        "duration_s": p.get("duration"),
        "moving_s": p.get("movingDuration") or None,
        "elevation_m": p.get("elevationGain"),
        "calories": p.get("calories"),
        "avg_hr": p.get("averageHR"),
        "max_hr": p.get("maxHR"),
        "avg_speed": p.get("averageSpeed") or None,
        "avg_power": p.get("avgPower"),
        "norm_power": p.get("normPower"),
        "avg_cadence": p.get("averageRunningCadenceInStepsPerMinute")
        or p.get("averageBikingCadenceInRevPerMinute"),
        "load": p.get("activityTrainingLoad"),
        "te_aerobic": p.get("aerobicTrainingEffect"),
        "te_anaerobic": p.get("anaerobicTrainingEffect"),
        "te_label": p.get("trainingEffectLabel"),
        "bb_impact": p.get("differenceBodyBattery"),
        **{f"z{z}_s": p.get(f"hrTimeInZone_{z}") for z in range(1, 6)},
    }


def record_rows(payloads: list[dict]) -> list[dict]:
    rows = []
    for field, sports, label, unit, best in RECORDS:
        entries = [
            (p[field], p["activityId"], p["startTimeLocal"][:10])
            for p in payloads
            if p.get(field)
            and (sports is None or sport_of(dig(p, "activityType", "typeKey")) in sports)
        ]
        if not entries:
            continue
        value, activity_id, day = best(entries, key=lambda e: e[0])
        earlier = [e[0] for e in entries if e[2] < day]
        rows.append(
            {
                "kind": f"{'+'.join(sports or ('any',))}:{field}",
                "label": label,
                "value": value,
                "unit": unit,
                "activity_id": activity_id,
                "date": day,
                "previous": best(earlier) if earlier else None,
            }
        )
    return rows


def intraday_rows(day: str, p: dict) -> list[dict]:
    start_gmt = datetime.fromisoformat(p["startTimestampGMT"]).replace(tzinfo=UTC)
    start_local = datetime.fromisoformat(p["startTimestampLocal"]).replace(tzinfo=UTC)
    offset = (start_local - start_gmt).total_seconds()
    minutes: dict[int, int] = {}
    for stamp, bpm in p.get("heartRateValues") or []:
        minute = clock_minutes(stamp + offset * 1000, day)
        if bpm and minute is not None and 0 <= minute < 1440:
            minutes[int(minute)] = bpm
    return [{"date": day, "minute": m, "bpm": b} for m, b in sorted(minutes.items())]


def run(con: sqlite3.Connection) -> None:
    days: dict[str, dict] = {}
    activities: list[dict] = []
    intraday: list[dict] = []
    for row in con.execute("SELECT endpoint, key, payload FROM raw"):
        endpoint, key = row["endpoint"], row["key"]
        payload = json.loads(row["payload"])
        if endpoint in DAILY_SOURCES:
            day = days.setdefault(key, {"date": key, **dict.fromkeys(DAILY_COLUMNS)})
            day.update(DAILY_SOURCES[endpoint](payload))
        elif endpoint == "activity":
            activities.append(payload)
        elif endpoint == "hr_day":
            intraday += intraday_rows(key, payload)

    insert(con, "daily", list(days.values()))
    rows = [activity_row(p) for p in activities]
    assert not rows or set(rows[0]) == {"id", *ACTIVITY_COLUMNS}
    insert(con, "activities", rows)
    insert(con, "records", record_rows(activities))
    insert(con, "intraday_hr", intraday)

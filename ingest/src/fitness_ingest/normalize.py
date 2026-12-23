"""raw JSON -> flat `daily`, `activities`, `records` and `intraday_hr` tables."""

import json
import sqlite3
from datetime import UTC, date, datetime
from typing import Any

from . import routes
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

INDOOR = ("treadmill", "indoor", "virtual")

# Zone 1 counts once per minute, zone 5 five times (Edwards' method).
EFFORT_WEIGHTS = (1, 2, 3, 4, 5)
REFERENCE_HR = (145, 150)  # 5-bpm buckets, so 145 to 154 bpm
REFERENCE_MIN_S = 300

TOP = 5
TIME_RECORDS = {
    "1k": "1 km",
    "mile": "1 mile",
    "5k": "5 km",
    "10k": "10 km",
    "10mi": "10 miles",
    "half": "Half marathon",
}
# (activities column, sports it counts for, label, unit). Lifts inflate ski ascent, so no skiing
# in "Most climbing".
SIZE_RECORDS = (
    ("distance_m", ("run",), "Longest run", "m"),
    ("distance_m", ("hike",), "Longest hike", "m"),
    ("distance_m", ("ride",), "Longest ride", "m"),
    ("distance_m", ("swim",), "Longest swim", "m"),
    ("elevation_m", ("run", "ride", "hike"), "Most climbing", "elev"),
    ("effort", None, "Highest relative effort", "effort"),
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


def is_indoor(type_key: str | None) -> bool:
    return any(word in (type_key or "") for word in INDOOR)


def relative_effort(hr_seconds: dict[str, float], floors: list[int]) -> float | None:
    """Minutes in each heart-rate zone times that zone's weight."""
    if not hr_seconds or len(floors) != len(EFFORT_WEIGHTS):
        return None
    total = 0.0
    for bpm, seconds in hr_seconds.items():
        zone = sum(int(bpm) >= floor for floor in floors)
        total += seconds / 60 * (EFFORT_WEIGHTS[zone - 1] if zone else 0)
    return total


def speed_at_reference(by_hr: dict[str, list[float]]) -> float | None:
    seconds = sum(by_hr.get(str(b), [0, 0])[0] for b in REFERENCE_HR)
    meters = sum(by_hr.get(str(b), [0, 0])[1] for b in REFERENCE_HR)
    return meters / seconds if seconds >= REFERENCE_MIN_S else None


def reserve_floors(max_hr: int, resting_hr: int) -> list[int]:
    """Zones at 50, 60, 70, 80 and 90% of heart-rate reserve (Karvonen).

    Garmin's default uses maximum heart rate alone, which puts easy running too low for anyone
    with a low resting heart rate.
    """
    return [round(resting_hr + share / 100 * (max_hr - resting_hr)) for share in range(50, 100, 10)]


def zone_floors(payload: list[dict] | None) -> list[int]:
    zones = next((z for z in payload or [] if z.get("sport") == "DEFAULT"), None)
    return [zones[f"zone{n}Floor"] for n in range(1, 6)] if zones else []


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


def zone_seconds(hr_seconds: dict[str, float], floors: list[int]) -> dict[str, float | None]:
    """From the recording, because Garmin only reports zone times on newer activities."""
    if not hr_seconds or not floors:
        return dict.fromkeys((f"z{z}_s" for z in range(1, 6)), None)
    ends = [*floors[1:], 999]
    return {
        f"z{z}_s": sum(s for bpm, s in hr_seconds.items() if low <= int(bpm) < high)
        for z, (low, high) in enumerate(zip(floors, ends, strict=True), 1)
    }


def activity_row(p: dict, track: dict, floors: list[int]) -> dict:
    stride = p.get("avgStrideLength")
    runs = sport_of(dig(p, "activityType", "typeKey")) == "run"
    paced = runs and not is_indoor(dig(p, "activityType", "typeKey"))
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
        **zone_seconds(track.get("hr_seconds") or {}, floors),
        "stride_m": stride / 100 if runs and stride else None,
        "contact_ms": p.get("avgGroundContactTime"),
        "oscillation_cm": p.get("avgVerticalOscillation"),
        "vertical_ratio": p.get("avgVerticalRatio"),
        "effort": relative_effort(track.get("hr_seconds") or {}, floors),
        # A treadmill's distance is the watch's guess, so pace from it means little.
        "per_beat_m": track.get("per_beat") if paced else None,
        "flat_speed": track.get("flat_speed") if paced else None,
        "reference_speed": speed_at_reference(track.get("by_hr") or {}) if paced else None,
        "drift": track.get("drift") if paced else None,
        "route_id": None,
    }


def effort_rows(activities: list[dict], tracks: dict[int, dict]) -> list[dict]:
    """Best time over each standard distance, for every outdoor run."""
    return [
        {"activity_id": a["id"], "distance": name, "date": a["date"], "seconds": seconds}
        for a in activities
        if a["sport"] == "run" and not is_indoor(a["type"])
        for name, seconds in (tracks.get(a["id"], {}).get("efforts") or {}).items()
    ]


def record_rows(activities: list[dict], efforts: list[dict]) -> list[dict]:
    """The top few of everything, at most one entry per activity."""
    rows: list[dict] = []

    def add(kind: str, label: str, unit: str, entries: list[tuple], reverse: bool) -> None:
        entries.sort(key=lambda e: e[0], reverse=reverse)
        rows.extend(
            {
                "kind": kind,
                "rank": rank,
                "label": label,
                "value": value,
                "unit": unit,
                "activity_id": activity_id,
                "date": day,
            }
            for rank, (value, activity_id, day) in enumerate(entries[:TOP], 1)
        )

    for name, label in TIME_RECORDS.items():
        found = [
            (e["seconds"], e["activity_id"], e["date"]) for e in efforts if e["distance"] == name
        ]
        add(name, label, "s", found, reverse=False)
    for column, sports, label, unit in SIZE_RECORDS:
        found = [
            (a[column], a["id"], a["date"])
            for a in activities
            if a[column] and (sports is None or a["sport"] in sports) and not is_indoor(a["type"])
        ]
        add(label, label, unit, found, reverse=True)
    return rows


def assign_routes(activities: list[dict], tracks: dict[int, dict]) -> list[dict]:
    """Set route_id on activities that share a path, and return the routes done at least twice."""
    items = [
        {"activity": a, "sport": a["sport"], "distance_m": a["distance_m"], "path": path}
        for a in sorted(activities, key=lambda a: a["start_local"])
        if a["sport"] in ("run", "ride", "hike", "walk")
        and a["distance_m"]
        and (path := tracks.get(a["id"], {}).get("route"))
    ]
    rows = []
    for members in routes.group(items):
        if len(members) < 2:
            continue
        done = [m["activity"] for m in members]
        for a in done:
            a["route_id"] = done[0]["id"]
        rows.append(
            {
                "id": done[0]["id"],
                "sport": done[0]["sport"],
                "name": done[-1]["location"] or done[-1]["name"],
                "times": len(done),
                "distance_m": sum(a["distance_m"] for a in done) / len(done),
                "first_date": done[0]["date"],
                "last_date": done[-1]["date"],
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


def run(con: sqlite3.Connection, profile: dict | None = None) -> None:
    days: dict[str, dict] = {}
    activities: list[dict] = []
    intraday: list[dict] = []
    floors: list[int] = []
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
        elif endpoint == "hr_zones":
            floors = zone_floors(payload)

    # Weigh-ins typed into the app. One made in Garmin on the same day wins.
    for entry in (profile or {}).get("weights", []):
        key = entry["date"]
        day = days.setdefault(key, {"date": key, **dict.fromkeys(DAILY_COLUMNS)})
        if day["weight_kg"] is None:
            day["weight_kg"] = entry["kg"]
    insert(con, "daily", list(days.values()))
    if profile and profile.get("maxHr") and profile.get("restingHr"):
        floors = reserve_floors(profile["maxHr"], profile["restingHr"])
    insert(con, "zones", [{"zone": z, "floor": f} for z, f in enumerate(floors, 1)])
    tracks = {r["id"]: json.loads(r["summary"]) for r in con.execute("SELECT * FROM tracks")}
    rows = [activity_row(p, tracks.get(p["activityId"], {}), floors) for p in activities]
    assert not rows or set(rows[0]) == {"id", *ACTIVITY_COLUMNS}
    efforts = effort_rows(rows, tracks)
    insert(con, "routes", assign_routes(rows, tracks))
    insert(con, "activities", rows)
    insert(con, "efforts", efforts)
    insert(con, "records", record_rows(rows, efforts))
    insert(con, "intraday_hr", intraday)

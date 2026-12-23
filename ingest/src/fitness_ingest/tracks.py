"""Original FIT recordings -> one compact summary per activity.

Decoding is slow, so summaries are cached in `tracks` and survive a rebuild. Bump VERSION when
`summarize` changes: every file is then decoded again from data/fit/, without re-downloading.
"""

import io
import json
import logging
import math
import sqlite3
import zipfile
from bisect import bisect_left
from pathlib import Path

from garmin_fit_sdk import Decoder, Stream

log = logging.getLogger(__name__)

VERSION = 3
EFFORT_DISTANCES = {
    "1k": 1000.0,
    "mile": 1609.344,
    "5k": 5000.0,
    "10k": 10000.0,
    "10mi": 16093.44,
    "half": 21097.5,
}
# A watch stopped at "13.1 miles" often reads a few meters short. Within this share of the
# distance the whole run counts, with its time scaled up to the full distance.
SHORTFALL = 0.005
WARMUP_S = 600
MAX_GAP_S = 30  # longer gaps are pauses, so nothing is attributed to them
SEGMENT_M = 50.0
GLITCH_MS = 8.0  # 3:21 a mile. Beyond a distance runner, but GPS jumps pass it easily.
ROUTE_POINTS = 200
SEMICIRCLE = 180 / 2**31


def read_records(zipped: bytes) -> list[dict]:
    with zipfile.ZipFile(io.BytesIO(zipped)) as archive:
        name = next((n for n in archive.namelist() if n.lower().endswith(".fit")), None)
        if name is None:
            return []
        data = bytearray(archive.read(name))
    messages, _ = Decoder(Stream.from_byte_array(data)).read(convert_datetimes_to_dates=False)
    out = []
    for r in messages.get("record_mesgs", []):
        lat, lng = r.get("position_lat"), r.get("position_long")
        out.append(
            {
                "t": r.get("timestamp"),
                "d": r.get("distance"),
                "hr": r.get("heart_rate"),
                "alt": r.get("enhanced_altitude", r.get("altitude")),
                "pos": None if lat is None or lng is None else (lat * SEMICIRCLE, lng * SEMICIRCLE),
            }
        )
    return [r for r in out if r["t"] is not None]


def repair(records: list[dict]) -> list[dict]:
    """Replace impossible jumps in distance with the run's median speed.

    The summary's pace figures are only used for runs, so faster sports don't matter here.
    """
    known = [r for r in records if r["d"] is not None]
    steps = [(b["d"] - a["d"], b["t"] - a["t"]) for a, b in zip(known, known[1:], strict=False)]
    speeds = sorted(m / s for m, s in steps if s > 0 and m > 0)
    if not speeds:
        return records
    typical = speeds[len(speeds) // 2]
    out, total, last = [], 0.0, None
    for r in records:
        if r["d"] is not None:
            if last is not None:
                meters, seconds = r["d"] - last["d"], r["t"] - last["t"]
                total += typical * seconds if meters > GLITCH_MS * seconds else max(0.0, meters)
            last = r
            r = {**r, "d": total}
        out.append(r)
    return out


def odometer(records: list[dict]) -> tuple[list[float], list[float]]:
    """(seconds from start, meters), strictly increasing in time, never decreasing in distance."""
    times: list[float] = []
    meters: list[float] = []
    for r in records:
        if r["d"] is None or (times and (r["t"] <= times[-1] or r["d"] < meters[-1])):
            continue
        times.append(r["t"])
        meters.append(r["d"])
    return [t - times[0] for t in times], [d - meters[0] for d in meters]


def at(xs: list[float], ys: list[float], x: float) -> float:
    """y at x by linear interpolation; xs must be sorted and contain x in its range."""
    i = bisect_left(xs, x)
    if i == 0:
        return ys[0]
    if xs[i] == x:
        return ys[i]
    share = (x - xs[i - 1]) / (xs[i] - xs[i - 1])
    return ys[i - 1] + share * (ys[i] - ys[i - 1])


def best_effort(times: list[float], meters: list[float], target: float) -> float | None:
    """Fewest elapsed seconds over any stretch of `target` meters. Stops count."""
    if not meters:
        return None
    total = meters[-1]
    if total < target:
        return times[-1] * target / total if total >= target * (1 - SHORTFALL) else None
    best = math.inf
    for t, d in zip(times, meters, strict=True):
        if d + target <= total:
            best = min(best, at(meters, times, d + target) - t)
        if d >= target:
            best = min(best, t - at(meters, times, d - target))
    return best


def grade_cost(grade: float) -> float:
    """Energy cost of running on a slope relative to flat (Minetti et al., 2002)."""
    g = max(-0.3, min(0.3, grade))
    return (155.4 * g**5 - 30.4 * g**4 - 43.3 * g**3 + 46.3 * g**2 + 19.5 * g + 3.6) / 3.6


def segments(records: list[dict]) -> list[dict]:
    """Moving stretches of about SEGMENT_M with mean heart rate and grade-adjusted distance."""
    out: list[dict] = []
    start = None
    beats: list[int] = []
    for previous, r in zip([None, *records], records, strict=False):
        if r["d"] is None:
            continue
        if start is None or (previous and r["t"] - previous["t"] > MAX_GAP_S):
            start, beats = r, []
            continue
        if r["hr"]:
            beats.append(r["hr"])
        meters, seconds = r["d"] - start["d"], r["t"] - start["t"]
        if meters < SEGMENT_M or seconds <= 0:
            continue
        climb = None
        if r["alt"] is not None and start["alt"] is not None:
            climb = r["alt"] - start["alt"]
        out.append(
            {
                "t": start["t"] - records[0]["t"],
                "s": seconds,
                "m": meters,
                "flat": meters * grade_cost((climb or 0) / meters),
                "hr": sum(beats) / len(beats) if beats else None,
            }
        )
        start, beats = r, []
    return out


def drift(parts: list[dict]) -> float | None:
    """How much less ground each heartbeat covers in the second half, as a share."""
    parts = [p for p in parts if p["hr"] and p["t"] >= WARMUP_S]
    if sum(p["s"] for p in parts) < 1800:
        return None
    half = (parts[0]["t"] + parts[-1]["t"]) / 2

    def per_beat(chosen: list[dict]) -> float:
        return sum(p["flat"] for p in chosen) / sum(p["hr"] * p["s"] / 60 for p in chosen)

    first, second = [p for p in parts if p["t"] < half], [p for p in parts if p["t"] >= half]
    return 1 - per_beat(second) / per_beat(first) if first and second else None


def route(records: list[dict]) -> list[list[float]]:
    """The path as ROUTE_POINTS points, evenly spaced by distance."""
    points = [(r["d"], r["pos"]) for r in records if r["d"] is not None and r["pos"]]
    path = [p for i, p in enumerate(points) if i == 0 or p[0] > points[i - 1][0]]
    if len(path) < 20 or path[-1][0] - path[0][0] < 400:
        return []
    ds = [d for d, _ in path]
    if any(b <= a for a, b in zip(ds, ds[1:], strict=False)):
        return []
    lats, lngs = [p[0] for _, p in path], [p[1] for _, p in path]
    step = (ds[-1] - ds[0]) / (ROUTE_POINTS - 1)
    marks = [min(ds[-1], ds[0] + i * step) for i in range(ROUTE_POINTS)]
    return [[round(at(ds, lats, m), 6), round(at(ds, lngs, m), 6)] for m in marks]


def summarize(recorded: list[dict]) -> dict:
    records = repair(recorded)
    times, meters = odometer(records) if any(r["d"] is not None for r in records) else ([], [])
    efforts = {k: best_effort(times, meters, d) for k, d in EFFORT_DISTANCES.items()}
    hr_seconds: dict[int, float] = {}
    for a, b in zip(records, records[1:], strict=False):
        gap = b["t"] - a["t"]
        if a["hr"] and 0 < gap <= MAX_GAP_S:
            hr_seconds[a["hr"]] = hr_seconds.get(a["hr"], 0) + gap
    parts = segments(records)
    # Heart rate lags effort at the start, so pace-at-a-heart-rate skips the warm-up.
    by_hr: dict[int, list[float]] = {}
    for p in parts:
        if p["hr"] and p["t"] >= WARMUP_S:
            bucket = by_hr.setdefault(int(p["hr"] // 5 * 5), [0.0, 0.0])
            bucket[0] += p["s"]
            bucket[1] += p["flat"]
    beats = sum(p["hr"] * p["s"] / 60 for p in parts if p["hr"])
    with_hr = [p for p in parts if p["hr"]]
    return {
        "efforts": {k: v for k, v in efforts.items() if v is not None},
        "hr_seconds": hr_seconds,
        "by_hr": by_hr,
        "per_beat": sum(p["flat"] for p in with_hr) / beats if beats else None,
        "flat_speed": sum(p["flat"] for p in parts) / sum(p["s"] for p in parts) if parts else None,
        "drift": drift(parts),
        "route": route(recorded),
    }


def update(con: sqlite3.Connection, folder: Path) -> int:
    """Summarize recordings that are new or were summarized by an older version."""
    done = {r["id"] for r in con.execute("SELECT id FROM tracks WHERE version = ?", (VERSION,))}
    todo = [p for p in sorted(folder.glob("*.zip")) if int(p.stem) not in done]
    for path in todo:
        try:
            summary = summarize(read_records(path.read_bytes()))
        except (zipfile.BadZipFile, RuntimeError, ValueError, IndexError, ZeroDivisionError) as exc:
            log.warning("could not read recording %s: %s", path.stem, exc)
            summary = {}
        con.execute(
            "INSERT INTO tracks (id, version, summary) VALUES (?, ?, ?) ON CONFLICT (id) "
            "DO UPDATE SET version = excluded.version, summary = excluded.summary",
            (int(path.stem), VERSION, json.dumps(summary, separators=(",", ":"))),
        )
    return len(todo)

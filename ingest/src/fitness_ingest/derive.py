"""Everything computed rather than measured: load model, readiness, insights, correlations.

The web app explains these formulas to the user (web/lib/explain.ts); keep the two in step.
"""

import math
import sqlite3
from datetime import date, timedelta

from .db import insert
from .stats import (
    benjamini_hochberg,
    clamp,
    detrend,
    ewma,
    mean,
    p_value,
    present,
    sd,
    spearman,
)

FITNESS_DAYS = 42
FATIGUE_DAYS = 7
BASELINE_DAYS = 60
BASELINE_MIN = 14
READINESS_WEIGHTS = {"r_hrv": 0.35, "r_sleep": 0.30, "r_rhr": 0.20, "r_load": 0.15}
READINESS_MIN_WEIGHT = 0.5
LOAD_RATIO_MIN = 15  # mean daily load over 4 weeks; about one workout a week. Below it, noise.
MIN_SD = {"hrv": 0.03, "rhr": 1.0}  # floor, so a very steady baseline doesn't exaggerate z
DEFAULT_SLEEP_NEED_MIN = 480
FALSE_DISCOVERY_RATE = 0.05
LONG_WINDOW = 90
EASY_MIN_SESSIONS = 4
EASY_SHARE_LOW = 0.6
EASY_LOOKBACK_DAYS = 56
NOTE_METRICS = ("hrv", "rhr", "sleep_h", "sleep_score")
NOTE_MIN_DAYS = 5
NOTE_CLEAR_DAYS = 10
# Stricter than the usual 2, because several tags and metrics are looked at together.
NOTE_CLEAR_ERRORS = 3
MIN_PAIRS = 60
MIN_EFFECT = 0.10

LINKS = (
    # x, y, days from x to y, sign of rho that means "yes", question.
    # The sleep row dated D is the night that ENDED on D.
    ("load", "hrv", 1, -1, "Does a hard day lower your HRV that night?"),
    ("load", "hrv", 2, -1, "Does a hard day still show in your HRV two nights later?"),
    ("load", "rhr", 1, 1, "Does a hard day raise your resting heart rate the next day?"),
    ("load", "sleep_h", 1, 1, "Do you sleep longer after a hard day?"),
    ("load", "sleep_score", 1, 1, "Do you sleep better after a hard day?"),
    ("load", "deep_h", 1, 1, "Do you get more deep sleep after a hard day?"),
    ("steps", "sleep_h", 1, 1, "Do you sleep longer after a high-step day?"),
    ("steps", "stress_avg", 0, -1, "Are high-step days less stressful?"),
    ("stress_avg", "hrv", 1, -1, "Does a stressful day lower your HRV that night?"),
    ("stress_avg", "sleep_score", 1, -1, "Does a stressful day hurt your sleep?"),
    ("stress_avg", "rhr", 1, 1, "Does a stressful day raise your resting heart rate?"),
    ("bed_min", "sleep_h", 0, -1, "Does a later bedtime cost you sleep?"),
    ("bed_min", "hrv", 0, -1, "Does a later bedtime lower your HRV?"),
    ("bed_min", "sleep_score", 0, -1, "Does a later bedtime lower your sleep score?"),
    ("bed_min", "rhr", 0, 1, "Does a later bedtime raise your resting heart rate?"),
    ("sleep_h", "hrv", 0, 1, "Do longer nights come with higher HRV?"),
    ("sleep_h", "rhr", 0, -1, "Do longer nights come with a lower resting heart rate?"),
    ("sleep_h", "stress_avg", 0, -1, "Are you less stressed after a longer night?"),
    ("sleep_h", "steps", 0, 1, "Do you move more after a longer night?"),
    ("hrv", "stress_avg", 0, -1, "Are high-HRV mornings followed by calmer days?"),
)


def calendar(con: sqlite3.Connection, today: date) -> list[dict]:
    """One row per calendar day with no gaps, so list offsets equal day offsets."""
    daily = {r["date"]: dict(r) for r in con.execute("SELECT * FROM daily")}
    loads = {
        r["date"]: r["load"]
        for r in con.execute("SELECT date, sum(load) AS load FROM activities GROUP BY date")
    }
    known = [*daily, *loads]
    if not known:
        return []
    day, last = date.fromisoformat(min(known)), min(today, date.fromisoformat(max(known)))
    out = []
    while day <= last:
        key = day.isoformat()
        row = {"date": key, **daily.get(key, {})}
        row["load"] = loads.get(key) or 0.0
        row["sleep_h"] = row["sleep_s"] / 3600 if row.get("sleep_s") else None
        row["deep_h"] = row["deep_s"] / 3600 if row.get("deep_s") else None
        out.append(row)
        day += timedelta(days=1)
    return out


def z_against_baseline(values: list[float | None], i: int, floor: float):
    """(baseline mean, z-score) of day i against the days before it."""
    before = present(values[max(0, i - BASELINE_DAYS) : i])
    if len(before) < BASELINE_MIN:
        return None, None
    base = mean(before)
    if values[i] is None:
        return base, None
    return base, (values[i] - base) / max(sd(before), floor)


def readiness(parts: dict[str, float | None]) -> float | None:
    """Weighted mean of whatever was measured; None if too little of it was."""
    weight = sum(READINESS_WEIGHTS[k] for k, v in parts.items() if v is not None)
    if weight < READINESS_MIN_WEIGHT:
        return None
    return sum(READINESS_WEIGHTS[k] * v for k, v in parts.items() if v is not None) / weight


def derived_rows(days: list[dict]) -> list[dict]:
    loads = [d["load"] for d in days]
    fitness, fatigue = ewma(loads, FITNESS_DAYS), ewma(loads, FATIGUE_DAYS)
    log_hrv = [math.log(d["hrv"]) if d.get("hrv") else None for d in days]
    rhr = [d.get("rhr") for d in days]
    rows = []
    for i, day in enumerate(days):
        # Form is what you woke up with, so it uses yesterday's fitness and fatigue.
        form = fitness[i - 1] - fatigue[i - 1] if i else None
        warm = i >= FITNESS_DAYS
        month = sum(loads[max(0, i - 27) : i + 1]) / 28
        week = sum(loads[max(0, i - 6) : i + 1]) / 7
        hrv_base, hrv_z = z_against_baseline(log_hrv, i, MIN_SD["hrv"])
        rhr_base, rhr_z = z_against_baseline(rhr, i, MIN_SD["rhr"])
        need = (day.get("sleep_need_min") or DEFAULT_SLEEP_NEED_MIN) / 60
        slept = day.get("sleep_h")
        relative_form = form / fitness[i - 1] if warm and fitness[i - 1] > 5 else None
        parts = {
            "r_hrv": None if hrv_z is None else clamp(75 + 15 * hrv_z),
            "r_sleep": None if slept is None else clamp(200 * (slept / need - 0.5)),
            "r_rhr": None if rhr_z is None else clamp(75 - 15 * rhr_z),
            "r_load": None if relative_form is None else clamp(75 + 80 * relative_form),
        }
        week_nights = [
            (d.get("sleep_need_min") or DEFAULT_SLEEP_NEED_MIN) / 60 - d["sleep_h"]
            for d in days[max(0, i - 6) : i + 1]
            if d.get("sleep_h")
        ]
        rows.append(
            {
                "date": day["date"],
                "load": day["load"],
                "fitness": fitness[i],
                "fatigue": fatigue[i],
                "form": form,
                "load_ratio": week / month if warm and month >= LOAD_RATIO_MIN else None,
                "readiness": readiness(parts),
                **parts,
                "hrv_base": None if hrv_base is None else math.exp(hrv_base),
                "hrv_z": hrv_z,
                "rhr_base": rhr_base,
                "rhr_z": rhr_z,
                "sleep_debt_h": max(0.0, sum(week_nights)) if len(week_nights) >= 4 else None,
            }
        )
    return rows


def link_rows(days: list[dict]) -> list[dict]:
    """Test each fixed question on day-to-day variation, not on shared long-term drift."""
    rows = []
    for x, y, lag, expected, question in LINKS:
        xs, ys = [d.get(x) for d in days], [d.get(y) for d in days]
        dx, dy = detrend(xs), detrend(ys)
        pairs = [
            (dx[i], dy[i + lag], xs[i], ys[i + lag])
            for i in range(len(days) - lag)
            if dx[i] is not None and dy[i + lag] is not None
        ]
        if len(pairs) < MIN_PAIRS:
            continue
        a, b = [p[0] for p in pairs], [p[1] for p in pairs]
        rho = spearman(a, b)
        pairs.sort(key=lambda p: p[0])
        third = len(pairs) // 3
        low, high = pairs[:third], pairs[-third:]
        rows.append(
            {
                "id": f"{x}-{y}-{lag}",
                "x": x,
                "y": y,
                "lag": lag,
                "expected": expected,
                "question": question,
                "n": len(pairs),
                "rho": rho,
                "p": p_value(rho, a, b),
                "solid": 0,
                # y on low-x and high-x days, as differences from the person's recent normal
                "low_mean": mean([p[1] for p in low]),
                "high_mean": mean([p[1] for p in high]),
                "low_cut": low[-1][0],
                "high_cut": high[0][0],
            }
        )
    solid = benjamini_hochberg([r["p"] for r in rows], FALSE_DISCOVERY_RATE)
    for row, ok in zip(rows, solid, strict=True):
        row["solid"] = int(ok and abs(row["rho"]) >= MIN_EFFECT)
    return rows


def insight_rows(days: list[dict], derived: list[dict], zones: tuple = ()) -> list[dict]:
    """Rules over recent data, most pressing first. tone: alert | watch | good."""
    found: list[dict] = []

    def add(id: str, tone: str, title: str, detail: str, action: str | None, metric: str) -> None:
        found.append(
            {
                "id": id,
                "tone": tone,
                "title": title,
                "detail": detail,
                "action": action,
                "metric": metric,
            }
        )

    if len(days) < BASELINE_DAYS:
        return []
    now = derived[-1]
    recent = derived[-3:]

    strained = [
        d
        for d in recent
        if d["hrv_z"] is not None
        and d["rhr_z"] is not None
        and d["hrv_z"] <= -1
        and d["rhr_z"] >= 1
    ]
    if len(strained) >= 2:
        add(
            "strain",
            "alert",
            "Your body is under strain",
            f"HRV was low and resting heart rate high on {len(strained)} of the last 3 days. "
            "That can follow hard training, poor sleep, alcohol, or an illness starting.",
            "Keep it easy until both settle.",
            "hrv",
        )

    ratio = now["load_ratio"]
    if ratio is not None and ratio >= 1.5:
        add(
            "load-spike",
            "alert",
            "Training load jumped",
            f"The last 7 days averaged {ratio:.1f}x your 4-week norm. Sudden jumps are harder to "
            "absorb than the same work built up gradually.",
            "Hold or trim volume this week.",
            "load",
        )
    elif ratio is not None and ratio >= 1.3:
        add(
            "load-rising",
            "watch",
            "Training load is climbing fast",
            f"The last 7 days averaged {ratio:.1f}x your 4-week norm.",
            "Avoid adding more on top this week.",
            "load",
        )
    elif ratio is not None and ratio <= 0.6:
        add(
            "load-drop",
            "watch",
            "You are training well below your norm",
            f"The last 7 days averaged {ratio:.1f}x your 4-week norm. Fine for a planned break.",
            "If it isn't planned, one or two easy sessions hold most of your fitness.",
            "load",
        )

    if len(derived) > 28 and derived[-29]["fitness"] and derived[-29]["fitness"] > 5:
        change = now["fitness"] / derived[-29]["fitness"] - 1
        if change >= 0.08 and now["fitness"] > derived[-8]["fitness"]:
            add(
                "fitness-up",
                "good",
                "Fitness is building",
                f"Your long-term training load is up {change:.0%} in 4 weeks.",
                None,
                "fitness",
            )
        elif change <= -0.12:
            add(
                "fitness-down",
                "watch",
                "Fitness is slipping",
                f"Your long-term training load is down {-change:.0%} in 4 weeks.",
                "Consistency matters more than intensity for rebuilding.",
                "fitness",
            )

    debt = now["sleep_debt_h"]
    if debt is not None and debt >= 5:
        add(
            "sleep-debt",
            "alert" if debt >= 9 else "watch",
            "You are behind on sleep",
            f"You got {debt:.1f} hours less than Garmin's estimated need over the last 7 nights.",
            "Going to bed 30 minutes earlier recovers about 3.5 hours a week.",
            "sleep_h",
        )
    elif debt is not None and debt < 1:
        add(
            "sleep-good",
            "good",
            "Sleep is on target",
            "You met your estimated sleep need over the last week.",
            None,
            "sleep_h",
        )

    beds = present([d.get("bed_min") for d in days[-14:]])
    spread = sd(beds)
    if len(beds) >= 10 and spread is not None and spread >= 60:
        add(
            "bedtime",
            "watch",
            "Your bedtime moves around a lot",
            f"It varied by about {spread:.0f} minutes either way over the last 2 weeks.",
            "Aim for a consistent one-hour window.",
            "bed_min",
        )

    def shift(metric: str, recent_days: int = 28, before_days: int = 90):
        new = present([d.get(metric) for d in days[-recent_days:]])
        old = present([d.get(metric) for d in days[-recent_days - before_days : -recent_days]])
        if len(new) < recent_days // 2 or len(old) < before_days // 2:
            return None
        return mean(new), mean(old)

    if rhr := shift("rhr"):
        new, old = rhr
        if new - old <= -2:
            add(
                "rhr-down",
                "good",
                "Resting heart rate is improving",
                f"{new:.0f} bpm over the last 4 weeks, down from {old:.0f} in the 3 months before.",
                None,
                "rhr",
            )
        elif new - old >= 3:
            add(
                "rhr-up",
                "watch",
                "Resting heart rate has drifted up",
                f"{new:.0f} bpm over the last 4 weeks, up from {old:.0f} in the 3 months before.",
                "Look at sleep, stress and training consistency first.",
                "rhr",
            )
    if hrv := shift("hrv"):
        new, old = hrv
        if new / old >= 1.07:
            add(
                "hrv-up",
                "good",
                "HRV is trending up",
                f"{new:.0f} ms over the last 4 weeks, up from {old:.0f}.",
                None,
                "hrv",
            )
        elif new / old <= 0.93:
            add(
                "hrv-down",
                "watch",
                "HRV is trending down",
                f"{new:.0f} ms over the last 4 weeks, down from {old:.0f}.",
                "Check whether sleep or life stress changed in the same period.",
                "hrv",
            )

    # A good month can hide a slow slide, so also compare this season with earlier years.
    for metric, name, unit, worse, limit in (
        ("rhr", "Resting heart rate", "bpm", 1, 0.06),
        ("hrv", "HRV", "ms", -1, 0.10),
    ):
        new = present([d.get(metric) for d in days[-LONG_WINDOW:]])
        for years in (3, 2, 1):
            end = len(days) - 365 * years
            old = present([d.get(metric) for d in days[max(0, end - LONG_WINDOW) : max(0, end)]])
            if min(len(new), len(old)) < LONG_WINDOW // 2:
                continue
            now_mean, then = mean(new), mean(old)
            if worse * (now_mean / then - 1) >= limit:
                span = "a year" if years == 1 else f"{years} years"
                add(
                    f"{metric}-long",
                    "watch",
                    f"{name} is {'higher' if worse > 0 else 'lower'} than {span} ago",
                    f"{now_mean:.0f} {unit} over the last 3 months, against {then:.0f} in the same "
                    f"months {span} earlier. Age, weight, training and a change of watch can all "
                    "contribute.",
                    None,
                    metric,
                )
            break

    # The latest day may still be in progress, so weekly totals stop at the day before.
    week = days[-8:-1]
    minutes = sum((d.get("moderate_min") or 0) + 2 * (d.get("vigorous_min") or 0) for d in week)
    if minutes < 150:
        add(
            "intensity",
            "watch",
            "Below the weekly activity guideline",
            f"{minutes:.0f} intensity minutes in the last 7 full days, against the WHO's 150 "
            "(vigorous minutes count double).",
            "A brisk 25-minute walk is worth about 25.",
            "intensity",
        )

    # zones: seconds in heart-rate zones 1-5 for each recent run or ride
    total = sum(map(sum, zones))
    if len(zones) >= EASY_MIN_SESSIONS and total:
        easy = sum(z[0] + z[1] for z in zones) / total
        if easy < EASY_SHARE_LOW:
            add(
                "too-hard",
                "watch",
                "Most of your cardio is not easy",
                f"Only {easy:.0%} of heart-rate time in your last {len(zones)} runs and rides was "
                "in zones 1-2. Endurance plans usually aim for around 80%.",
                "Slow down on easy days until you can talk in full sentences.",
                "zones",
            )

    order = {"alert": 0, "watch": 1, "good": 2}
    found.sort(key=lambda r: order[r["tone"]])
    return [{**row, "rank": rank} for rank, row in enumerate(found)]


def note_rows(days: list[dict], notes: dict[str, dict]) -> list[dict]:
    """Compare the night after each tagged day with the night after untagged ones.

    A difference is only called clear with enough days and a gap well beyond ordinary variation.
    """
    tags = sorted({t for note in notes.values() for t in note.get("tags", [])})
    rows = []
    for metric in NOTE_METRICS:
        change = detrend([d.get(metric) for d in days])
        after = [(days[i]["date"], change[i + 1]) for i in range(len(days) - 1)]
        for tag in tags:
            with_tag = [
                v for day, v in after if v is not None and tag in notes.get(day, {}).get("tags", [])
            ]
            without = [
                v for day, v in after if v is not None and not notes.get(day, {}).get("tags")
            ]
            if len(with_tag) < NOTE_MIN_DAYS or len(without) < MIN_PAIRS:
                continue
            gap = mean(with_tag) - mean(without)
            error = math.sqrt(sd(with_tag) ** 2 / len(with_tag) + sd(without) ** 2 / len(without))
            clear = len(with_tag) >= NOTE_CLEAR_DAYS and abs(gap) > NOTE_CLEAR_ERRORS * error
            rows.append(
                {
                    "tag": tag,
                    "metric": metric,
                    "n": len(with_tag),
                    "difference": gap,
                    "clear": int(clear),
                }
            )
    return rows


def run(con: sqlite3.Connection, today: date, profile: dict | None = None) -> None:
    days = calendar(con, today)
    derived = derived_rows(days)
    insert(con, "derived", derived)
    zones = tuple(
        tuple(r)
        for r in con.execute(
            "SELECT z1_s, z2_s, z3_s, z4_s, z5_s FROM activities "
            "WHERE sport IN ('run', 'ride') AND z1_s IS NOT NULL AND date > ?",
            ((today - timedelta(days=EASY_LOOKBACK_DAYS)).isoformat(),),
        )
    )
    insert(con, "insights", insight_rows(days, derived, zones))
    insert(con, "links", link_rows(days))
    insert(con, "note_effects", note_rows(days, (profile or {}).get("notes", {})))

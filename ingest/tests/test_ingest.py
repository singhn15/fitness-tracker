import json
import math
from datetime import date, timedelta

import pytest
from garmin_personal_api import HttpError

from fitness_ingest import db, derive, normalize, routes, stats, sync, tracks
from fitness_ingest.garmin import Garmin

TODAY = date(2026, 3, 1)


def http_error(status: int) -> HttpError:
    return HttpError(status_code=status, method="GET", url="x", response_text="")


class FakeClient:
    """Scripted SDK client: pops one outcome per call."""

    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.tokens = []

    def fetch(self, *args):
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    def update_bearer_token(self, token):
        self.tokens.append(token)


def garmin_with(outcomes):
    garmin = Garmin.__new__(Garmin)
    garmin._client, garmin._key, garmin.calls = FakeClient(outcomes), "k", 0
    garmin.waits = []
    garmin._sleep = garmin.waits.append
    garmin._token = lambda force=False: "fresh"
    return garmin


@pytest.fixture
def con(tmp_path):
    return db.connect(tmp_path / "t.db")


def activity(id, day, load=100.0, kind="running", **extra):
    return {
        "activityId": id,
        "startTimeLocal": f"{day} 07:00:00",
        "activityType": {"typeKey": kind},
        "activityTrainingLoad": load,
        **extra,
    }


# --- client -----------------------------------------------------------------------------


def test_rate_limit_is_retried_then_succeeds():
    garmin = garmin_with([http_error(429), http_error(503), "ok"])
    assert garmin.call("fetch") == "ok"
    assert [w for w in garmin.waits if w >= 5] == [5, 20]


def test_expired_token_is_refreshed_once_only():
    garmin = garmin_with([http_error(401), "ok"])
    assert garmin.call("fetch") == "ok"
    assert garmin._client.tokens == ["fresh"]
    with pytest.raises(HttpError):
        garmin_with([http_error(401), http_error(401)]).call("fetch")


def test_rejected_range_is_split_without_gaps_or_overlap():
    garmin = garmin_with([])
    asked = []

    def fetch(start, end):
        if (end - start).days >= 10:
            raise http_error(400)
        asked.append((start, end))
        return [start]

    garmin._client.fetch = fetch
    garmin.fetch_range("fetch", TODAY, TODAY + timedelta(days=30))
    covered = [a + timedelta(days=i) for a, b in asked for i in range((b - a).days + 1)]
    assert covered == [TODAY + timedelta(days=i) for i in range(31)]


# --- sync -------------------------------------------------------------------------------


def test_windows_cover_range_exactly_once():
    spans = list(sync.windows(TODAY, TODAY + timedelta(days=64), 28))
    days = sorted(a + timedelta(days=i) for a, b in spans for i in range((b - a).days + 1))
    assert days == [TODAY + timedelta(days=i) for i in range(65)]


def test_activity_sync_is_idempotent_and_mirrors_deletions(con):
    a, b = activity(1, "2026-02-01"), activity(2, "2026-02-02")
    for pages in ([[a, b], []], [[a, b], []], [[b], []]):
        garmin = garmin_with([])
        garmin.call = lambda *_, pages=pages, **__: pages.pop(0)
        sync.pull_activities(con, garmin, date(2026, 1, 15))
    assert [r["key"] for r in con.execute("SELECT key FROM raw")] == ["2"]


def test_empty_activity_listing_never_deletes(con):
    sync.store(con, "activity", "1", activity(1, "2026-02-01"))
    garmin = garmin_with([])
    garmin.call = lambda *_, **__: []
    sync.pull_activities(con, garmin, None)
    assert con.execute("SELECT count(*) FROM raw").fetchone()[0] == 1


def test_failed_rebuild_keeps_previous_tables(con, monkeypatch):
    sync.store(con, "activity", "1", activity(1, "2026-02-01"))
    sync.rebuild(con, TODAY)
    monkeypatch.setattr(derive, "run", lambda *_: 1 / 0)
    with pytest.raises(ZeroDivisionError):
        sync.rebuild(con, TODAY)
    assert con.execute("SELECT count(*) FROM activities").fetchone()[0] == 1


# --- normalize --------------------------------------------------------------------------


def test_bedtime_before_midnight_is_negative():
    # 2026-02-28 23:30 wall clock, encoded as UTC the way Garmin does
    assert normalize.clock_minutes(1772321400000, "2026-03-01") == -30


def test_not_measured_stress_is_null_not_negative():
    assert normalize.from_daily({"stress": {"avgLevel": -1}})["stress_avg"] is None


def recording(speeds, hr=150, start=1000):
    """One record per second, moving at each given speed (m/s)."""
    out, d = [], 0.0
    for i, v in enumerate([0.0, *speeds]):
        d += v
        out.append({"t": start + i, "d": d, "hr": hr, "alt": 0.0, "pos": None})
    return out


def test_best_effort_finds_the_fast_stretch_inside_a_longer_run():
    records = recording([2.5] * 400 + [5.0] * 200 + [2.5] * 400)
    assert tracks.best_effort(*tracks.odometer(records), 1000) == pytest.approx(200)


def test_best_effort_counts_pauses_and_allows_a_slightly_short_course():
    records = recording([4.0] * 250)
    for r in records[100:]:
        r["t"] += 60
    assert tracks.best_effort(*tracks.odometer(records), 1000) == pytest.approx(310)
    short = recording([4.0] * 249)  # 996 m
    assert tracks.best_effort(*tracks.odometer(short), 1000) == pytest.approx(250)
    assert tracks.best_effort(*tracks.odometer(short), 1100) is None


def test_gps_jump_does_not_create_a_record():
    records = recording([3.0] * 1000)
    for r in records[500:]:
        r["d"] += 400
    assert tracks.summarize(records)["efforts"]["1k"] == pytest.approx(1000 / 3, rel=0.01)


def test_flat_running_is_not_grade_adjusted_and_uphill_counts_more():
    assert tracks.grade_cost(0) == pytest.approx(1)
    assert tracks.grade_cost(0.1) > 1.4
    assert tracks.summarize(recording([3.0] * 600))["flat_speed"] == pytest.approx(3.0)


def test_drift_is_positive_when_heart_rate_climbs_at_the_same_pace():
    records = recording([3.0] * 3600)
    for r in records[2100:]:
        r["hr"] = 165
    assert tracks.summarize(records)["drift"] == pytest.approx(1 - 150 / 165, abs=0.01)


def test_relative_effort_weights_minutes_by_zone():
    floors = [100, 120, 140, 160, 180]
    assert normalize.relative_effort({"90": 600, "110": 600, "185": 120}, floors) == 10 + 10
    assert normalize.relative_effort({}, floors) is None


def test_zones_use_the_profile_when_it_has_heart_rates(con):
    garmin = [{"sport": "DEFAULT", **{f"zone{n}Floor": 80 + 20 * n for n in range(1, 6)}}]
    sync.store(con, "hr_zones", "latest", garmin)

    def floors(profile):
        sync.rebuild(con, TODAY, profile)
        return [r["floor"] for r in con.execute("SELECT floor FROM zones ORDER BY zone")]

    assert floors({}) == [100, 120, 140, 160, 180]
    assert floors({"maxHr": 190, "restingHr": 50}) == [120, 134, 148, 162, 176]


def test_typed_weigh_ins_are_added_but_garmin_wins(con):
    garmin = {"summaryDate": "2026-02-01", "latestWeight": {"weight": 80000}}
    sync.store(con, "weight", "2026-02-01", garmin)
    typed = [{"date": "2026-02-01", "kg": 90}, {"date": "2026-02-05", "kg": 79.5}]
    sync.rebuild(con, TODAY, {"weights": typed})
    rows = con.execute("SELECT date, weight_kg FROM daily ORDER BY date").fetchall()
    assert [tuple(r) for r in rows] == [("2026-02-01", 80), ("2026-02-05", 79.5)]


def test_records_keep_top_five_and_skip_treadmills_and_ski_lifts(con):
    runs = [activity(i, f"2026-01-{i:02d}", distance=5000 + i) for i in range(1, 8)]
    treadmill = activity(20, "2026-02-01", kind="treadmill_running", distance=9000)
    ski = activity(30, "2026-02-02", kind="resort_skiing", elevationGain=4000)
    for p in [*runs, treadmill, ski]:
        sync.store(con, "activity", str(p["activityId"]), p)
    for id, seconds in ((1, 1500), (2, 1400), (20, 900)):
        con.execute(
            "INSERT INTO tracks VALUES (?, 1, ?)", (id, json.dumps({"efforts": {"5k": seconds}}))
        )
    sync.rebuild(con, TODAY)

    def ids(kind):
        return [
            r["activity_id"]
            for r in con.execute("SELECT * FROM records WHERE kind = ? ORDER BY rank", (kind,))
        ]

    assert ids("5k") == [2, 1]
    assert ids("Longest run") == [7, 6, 5, 4, 3]
    assert ids("Most climbing") == []


# --- routes -----------------------------------------------------------------------------


def loop(shift=0.0, reverse=False, radius=0.005):
    points = [
        [
            40 + shift + radius * math.sin(a / 199 * math.tau),
            -105 + radius * math.cos(a / 199 * math.tau),
        ]
        for a in range(200)
    ]
    return {"sport": "run", "distance_m": 3500.0, "path": points[::-1] if reverse else points}


def test_same_loop_matches_despite_gps_error_but_not_reversed_or_elsewhere():
    assert routes.same_route(loop(), loop(shift=0.0002))
    assert not routes.same_route(loop(), loop(reverse=True))
    assert not routes.same_route(loop(), loop(shift=0.01))
    assert not routes.same_route(loop(), {**loop(), "sport": "hike"})


# --- derive -----------------------------------------------------------------------------


def days(n, **series):
    start = TODAY - timedelta(days=n - 1)
    return [
        {
            "date": (start + timedelta(days=i)).isoformat(),
            "load": 0.0,
            **{k: f(i) for k, f in series.items()},
        }
        for i in range(n)
    ]


def test_calendar_fills_missing_days(con):
    for id, day in ((1, "2026-02-01"), (2, "2026-02-04")):
        sync.store(con, "activity", str(id), activity(id, day))
    sync.rebuild(con, TODAY)
    assert [r["load"] for r in con.execute("SELECT load FROM derived")] == [100, 0, 0, 100]


def test_constant_load_converges_to_zero_form_and_ratio_one():
    last = derive.derived_rows(days(400, load=lambda i: 50.0))[-1]
    assert last["fitness"] == pytest.approx(50, rel=0.01)
    assert last["form"] == pytest.approx(0, abs=0.1)
    assert last["load_ratio"] == pytest.approx(1)


def test_load_ratio_hidden_when_barely_training():
    assert derive.derived_rows(days(100, load=lambda i: 5.0))[-1]["load_ratio"] is None


def test_readiness_ignores_missing_parts_but_needs_half_the_weight():
    parts = {"r_hrv": 80.0, "r_sleep": 60.0, "r_rhr": None, "r_load": None}
    assert derive.readiness(parts) == pytest.approx((0.35 * 80 + 0.30 * 60) / 0.65)
    assert derive.readiness({**parts, "r_hrv": None}) is None


def test_baseline_excludes_the_day_being_scored():
    rows = derive.derived_rows(days(80, rhr=lambda i: 70 if i == 79 else 50 + i % 2))
    assert rows[-1]["rhr_base"] == pytest.approx(50.5)
    assert rows[-1]["rhr_z"] > 5


def test_shared_long_term_drift_is_not_reported_as_a_link():
    import random

    rng = random.Random(4)
    drift = days(
        600, sleep_h=lambda i: 6 + i / 300 + rng.random(), hrv=lambda i: 60 + i / 20 + rng.random()
    )
    raw = stats.spearman([d["sleep_h"] for d in drift], [d["hrv"] for d in drift])
    link = next(r for r in derive.link_rows(drift) if r["id"] == "sleep_h-hrv-0")
    assert raw > 0.7 and abs(link["rho"]) < 0.15 and not link["solid"]


def test_real_lagged_effect_is_found():
    import random

    rng = random.Random(1)
    loads = [rng.choice([0.0, 0.0, 120.0]) for _ in range(400)]
    link = next(
        r
        for r in derive.link_rows(
            days(
                400,
                load=lambda i: loads[i],
                hrv=lambda i: 80 - loads[i - 1] / 20 + rng.gauss(0, 3) if i else 80,
            )
        )
        if r["id"] == "load-hrv-1"
    )
    assert link["solid"] and link["rho"] < -0.3 and link["high_mean"] < link["low_mean"]


def test_benjamini_hochberg():
    assert stats.benjamini_hochberg([0.001, 0.9, 0.02, 0.04], 0.05) == [True, False, True, False]


def test_load_spike_raises_alert():
    rows = days(200, load=lambda i: 90.0 if i >= 193 else 20.0)
    found = {r["id"]: r["tone"] for r in derive.insight_rows(rows, derive.derived_rows(rows))}
    assert found["load-spike"] == "alert"


def test_ewma_time_constant():
    assert stats.ewma([1.0] * 42, 42)[-1] == pytest.approx(1 - math.exp(-1))


def test_raw_json_roundtrip(con):
    sync.store(con, "daily", "2026-01-01", {"a": [1, None]})
    assert json.loads(con.execute("SELECT payload FROM raw").fetchone()[0]) == {"a": [1, None]}


def test_mostly_hard_training_is_flagged():
    rows = days(100, load=lambda i: 50.0)
    derived = derive.derived_rows(rows)
    hard, easy = ((60, 300, 900, 1200, 60),) * 5, ((900, 1800, 200, 0, 0),) * 5
    assert "too-hard" in {r["id"] for r in derive.insight_rows(rows, derived, hard)}
    assert "too-hard" not in {r["id"] for r in derive.insight_rows(rows, derived, easy)}


def test_long_slide_is_flagged_even_when_the_last_month_improved():
    n = 1400
    rows = days(n, rhr=lambda i: (45 if i < 700 else 56) - (4 if i > n - 28 else 0) + i % 2)
    found = {r["id"]: r["title"] for r in derive.insight_rows(rows, derive.derived_rows(rows))}
    assert "rhr-down" in found
    assert found["rhr-long"] == "Resting heart rate is higher than 3 years ago"


def test_note_effects_need_enough_days_and_a_real_gap():
    import random

    rng = random.Random(2)
    noise = [rng.gauss(0, 4) for _ in range(300)]
    drinks = set(range(60, 300, 12))
    rows = days(300, hrv=lambda i: 80 + noise[i] - (12 if i - 1 in drinks else 0))
    notes = {rows[i]["date"]: {"tags": ["alcohol"]} for i in drinks}
    notes |= {rows[i]["date"]: {"tags": ["travel"]} for i in range(65, 300, 20)}
    notes |= {rows[i]["date"]: {"tags": ["sick"]} for i in (101, 102, 103)}
    found = {r["tag"]: r for r in derive.note_rows(rows, notes)}
    assert found["alcohol"]["clear"] and found["alcohol"]["difference"] == pytest.approx(-12, abs=3)
    assert not found["travel"]["clear"]
    assert "sick" not in found

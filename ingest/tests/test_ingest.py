import json
import math
from datetime import date, timedelta

import pytest
from garmin_personal_api import HttpError

from fitness_ingest import db, derive, normalize, stats, sync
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


def test_records_pick_best_and_ignore_ski_lift_ascent():
    rows = normalize.record_rows(
        [
            activity(1, "2026-01-01", fastestSplit_5000=1500, elevationGain=50),
            activity(2, "2026-02-01", fastestSplit_5000=1400, elevationGain=80),
            activity(3, "2026-02-02", kind="resort_skiing", elevationGain=4000),
        ]
    )
    best = {r["label"]: r for r in rows}
    assert (best["Fastest 5 km"]["value"], best["Fastest 5 km"]["previous"]) == (1400, 1500)
    assert best["Most climbing"]["activity_id"] == 2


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

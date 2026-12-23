"""Garmin client wrapper: pacing, retries, token refresh and range splitting."""

import logging
import time
from collections.abc import Callable
from datetime import date, timedelta
from typing import Any

import requests
from garmin_personal_api import GarminPersonalApiClient, HttpError, PersonalApiAuthenticator

log = logging.getLogger(__name__)

PACE_SECONDS = 0.35
RETRY_WAITS = (5, 20, 60)
TRANSIENT = {429, 500, 502, 503, 504}


class Garmin:
    def __init__(self, key: str, sleep: Callable[[float], None] = time.sleep) -> None:
        self._key = key
        self._sleep = sleep
        self._client = GarminPersonalApiClient(self._token())
        self.calls = 0

    def _token(self, force: bool = False) -> str:
        with PersonalApiAuthenticator() as auth:
            return auth.obtain_token(self._key, force_refresh=force).access_token

    def call(self, method: str, *args: Any, **kwargs: Any) -> Any:
        refreshed = False
        attempt = 0
        while True:
            self._sleep(PACE_SECONDS)
            self.calls += 1
            try:
                return getattr(self._client, method)(*args, **kwargs)
            except HttpError as exc:
                if exc.status_code == 401 and not refreshed:
                    refreshed = True
                    self._client.update_bearer_token(self._token(force=True))
                    continue
                if exc.status_code not in TRANSIENT or attempt >= len(RETRY_WAITS):
                    raise
                reason = f"HTTP {exc.status_code}"
            except (requests.ConnectionError, requests.Timeout) as exc:
                if attempt >= len(RETRY_WAITS):
                    raise
                reason = type(exc).__name__
            log.warning("%s: %s, retrying in %ss", method, reason, RETRY_WAITS[attempt])
            self._sleep(RETRY_WAITS[attempt])
            attempt += 1

    def fetch_range(self, method: str, start: date, end: date) -> list[Any]:
        """Fetch an inclusive range, halving it if Garmin rejects the span with a 400."""
        try:
            return [self.call(method, start, end)]
        except HttpError as exc:
            if exc.status_code != 400 or start >= end:
                raise
        middle = start + (end - start) // 2
        return self.fetch_range(method, start, middle) + self.fetch_range(
            method, middle + timedelta(days=1), end
        )

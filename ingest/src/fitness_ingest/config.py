"""Paths and secrets. The API key is read straight from .env and never exported."""

import os
from pathlib import Path

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[3]
DB_PATH = Path(os.environ.get("FITNESS_DB", ROOT / "data" / "fitness.db"))
ENV_FILE = ROOT / ".env"
KEY_NAME = "GARMIN_API_KEY"


class ConfigError(Exception):
    pass


def api_key() -> str:
    key = os.environ.get(KEY_NAME) or dotenv_values(ENV_FILE).get(KEY_NAME)
    if not key or not key.strip():
        raise ConfigError(f"{KEY_NAME} is not set. Add it to {ENV_FILE}")
    return key.strip()

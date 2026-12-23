"""Paths and secrets. The API key is read straight from .env and never exported."""

import json
import os
from pathlib import Path

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[3]
DB_PATH = Path(os.environ.get("FITNESS_DB", ROOT / "data" / "fitness.db"))
ENV_FILE = ROOT / ".env"
KEY_NAME = "GARMIN_API_KEY"


def profile(db_path: Path = DB_PATH) -> dict:
    """Choices the user made in the web app, which writes this file (web/lib/profile.ts)."""
    path = db_path.parent / "profile.json"
    return json.loads(path.read_text()) if path.exists() else {}


class ConfigError(Exception):
    pass


def api_key() -> str:
    key = os.environ.get(KEY_NAME) or dotenv_values(ENV_FILE).get(KEY_NAME)
    if not key or not key.strip():
        raise ConfigError(f"{KEY_NAME} is not set. Add it to {ENV_FILE}")
    return key.strip()

"""fitness sync | rebuild | status | schedule"""

import argparse
import logging
import plistlib
import shutil
import subprocess
import sys
from pathlib import Path

import requests
from garmin_personal_api import GarminPersonalApiError, HttpError

from . import config, db, sync, tracks
from .garmin import Garmin

LABEL = "local.fitness-tracker.sync"
PLIST = Path.home() / "Library" / "LaunchAgents" / f"{LABEL}.plist"
LOG = config.ROOT / "data" / "sync.log"


def cmd_sync(args: argparse.Namespace) -> None:
    result = sync.run(config.DB_PATH, lambda: Garmin(config.api_key()), full=args.full)
    print(f"Synced ({result['mode']}) from {result['since']} in {result['calls']} API calls.")


def cmd_rebuild(_: argparse.Namespace) -> None:
    con = db.connect(config.DB_PATH)
    tracks.update(con, config.DB_PATH.parent / "fit")
    sync.rebuild(con, profile=config.profile())
    print("Rebuilt all derived tables from raw data.")


def cmd_status(_: argparse.Namespace) -> None:
    con = db.connect(config.DB_PATH)
    for r in con.execute("SELECT * FROM sync_runs ORDER BY id DESC LIMIT 5"):
        print(r["started_at"], "UTC", r["mode"], r["status"], r["error"] or "")
    for r in con.execute(
        "SELECT endpoint, count(*) n, min(key) a, max(key) b FROM raw GROUP BY endpoint"
    ):
        span = "" if r["endpoint"] == "activity" else f"{r['a']} .. {r['b']}"
        print(f"{r['endpoint']:<12} {r['n']:>6}  {span}")


def cmd_schedule(args: argparse.Namespace) -> None:
    domain = f"gui/{subprocess.check_output(['id', '-u'], text=True).strip()}"
    subprocess.run(["launchctl", "bootout", f"{domain}/{LABEL}"], capture_output=True)
    if args.action == "off":
        PLIST.unlink(missing_ok=True)
        print("Automatic sync is off.")
        return
    uv = shutil.which("uv")
    if uv is None:
        sys.exit("uv was not found on PATH")
    PLIST.parent.mkdir(parents=True, exist_ok=True)
    PLIST.write_bytes(
        plistlib.dumps(
            {
                "Label": LABEL,
                "ProgramArguments": [
                    uv,
                    "run",
                    "--project",
                    str(config.ROOT / "ingest"),
                    "fitness",
                    "sync",
                ],
                # launchd runs a missed job when the Mac wakes.
                "StartCalendarInterval": [{"Hour": h, "Minute": 15} for h in (7, 12, 18, 22)],
                "StandardOutPath": str(LOG),
                "StandardErrorPath": str(LOG),
            }
        )
    )
    subprocess.run(["launchctl", "bootstrap", domain, str(PLIST)], check=True)
    print(f"Syncing daily at 07:15, 12:15, 18:15 and 22:15. Log: {LOG}")


def main() -> None:
    parser = argparse.ArgumentParser(prog="fitness", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    p = commands.add_parser("sync", help="fetch new data (the first run fetches all history)")
    p.add_argument("--full", action="store_true", help="re-fetch all history")
    p.set_defaults(run=cmd_sync)
    p = commands.add_parser("rebuild", help="recompute derived tables without calling Garmin")
    p.set_defaults(run=cmd_rebuild)
    p = commands.add_parser("status", help="show recent syncs and stored data")
    p.set_defaults(run=cmd_status)
    p = commands.add_parser("schedule", help="turn automatic sync on or off (macOS launchd)")
    p.add_argument("action", choices=["on", "off"])
    p.set_defaults(run=cmd_schedule)
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    logging.getLogger("garmin_personal_api").setLevel(logging.WARNING)
    try:
        args.run(args)
    except HttpError as exc:
        if exc.status_code in (401, 403):
            sys.exit(
                f"Garmin rejected the API key (HTTP {exc.status_code}). It may have expired; "
                "create a new one and update .env."
            )
        sys.exit(f"Garmin error: HTTP {exc.status_code}")
    except (config.ConfigError, GarminPersonalApiError, sync.AlreadyRunning) as exc:
        sys.exit(str(exc))
    except requests.RequestException as exc:
        sys.exit(f"Network error: {type(exc).__name__}")

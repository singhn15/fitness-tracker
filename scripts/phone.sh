#!/bin/bash
# Opens the dashboard on your own phone through Tailscale.
#
#   scripts/phone.sh on       build the app, keep it running, and share it with your devices
#   scripts/phone.sh off      stop sharing and stop running it
#   scripts/phone.sh status   show whether it's running, and its address
#
# Run `on` again after changing the code. It uses `tailscale serve`, which only reaches devices on
# your own Tailscale network. Never use `tailscale funnel` for this: that is the public internet.

set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
label="local.fitness-tracker.web"
plist="$HOME/Library/LaunchAgents/$label.plist"
port=3100
domain="gui/$(id -u)"

fail() { echo "$1" >&2; exit 1; }

find_tailscale() {
  local app="/Applications/Tailscale.app/Contents/MacOS/Tailscale"
  if command -v tailscale >/dev/null; then tailscale="$(command -v tailscale)"
  elif [ -x "$app" ]; then tailscale="$app"
  else fail "Tailscale isn't installed. Get it from https://tailscale.com/download, sign in, then run this again."
  fi
}

# Sets $host (this Mac's name on your network) and $user (the account it's signed in to).
read_identity() {
  local lines
  lines="$("$tailscale" status --json 2>/dev/null | python3 -I -c '
import json, sys
try:
    s = json.load(sys.stdin)
except ValueError:
    sys.exit(1)
if s.get("BackendState") != "Running":
    sys.exit(1)
me = s["Self"]
print(me["DNSName"].rstrip("."))
print(s["User"][str(me["UserID"])]["LoginName"])
')" || fail "Tailscale isn't connected. Open it, sign in, then run this again."
  host="$(sed -n 1p <<<"$lines")"
  user="$(sed -n 2p <<<"$lines")"
  [ -n "$host" ] && [ -n "$user" ] || fail "Tailscale didn't report this Mac's name. Turn on MagicDNS at https://login.tailscale.com/admin/dns"
}

stop_app() { launchctl bootout "$domain/$label" 2>/dev/null || true; }

answers() { curl -s -o /dev/null --max-time 5 "http://127.0.0.1:$port/"; }

turn_on() {
  find_tailscale
  read_identity
  local node uv
  node="$(command -v node)" || fail "node wasn't found."
  uv="$(command -v uv)" || fail "uv wasn't found."

  echo "Building the app..."
  (cd "$root/web" && npm run build >/dev/null) || fail "The build failed. Run 'npm run build' in web/ to see why."

  stop_app
  mkdir -p "$(dirname "$plist")"
  # uv has to be on PATH for the Sync now button.
  python3 -I - "$plist" "$label" "$root" "$node" "$(dirname "$node"):$(dirname "$uv"):/usr/bin:/bin" "$port" "$host" "$user" <<'PY'
import plistlib, sys
plist, label, root, node, path, port, host, user = sys.argv[1:]
with open(plist, "wb") as f:
    plistlib.dump({
        "Label": label,
        "ProgramArguments": [node, f"{root}/web/node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port],
        "WorkingDirectory": f"{root}/web",
        "EnvironmentVariables": {
            "PATH": path, "NEXT_TELEMETRY_DISABLED": "1",
            "FITNESS_PHONE_HOST": host, "FITNESS_PHONE_USER": user,
        },
        "RunAtLoad": True, "KeepAlive": True,
        "StandardOutPath": f"{root}/data/web.log", "StandardErrorPath": f"{root}/data/web.log",
    }, f)
PY
  chmod 600 "$plist"
  # launchd can take a moment to finish removing the old copy.
  local tries=0
  until launchctl bootstrap "$domain" "$plist" 2>/dev/null; do
    tries=$((tries + 1)); [ "$tries" -lt 10 ] || fail "macOS wouldn't start the app. Try again in a minute."
    sleep 1
  done
  tries=0
  until answers; do
    tries=$((tries + 1)); [ "$tries" -lt 30 ] || fail "The app didn't start. See $root/data/web.log"
    sleep 1
  done

  # Output stays visible: the first time, Tailscale may print a link for turning on HTTPS.
  "$tailscale" serve --bg "$port" || fail "Tailscale couldn't share it. Follow any link above, then run this again."
  echo "Ready. On your phone, open: https://$host"
  echo "Only $user can open it, and only while this Mac is on, awake and online."
}

turn_off() {
  stop_app
  rm -f "$plist"
  find_tailscale
  "$tailscale" serve --https=443 off >/dev/null 2>&1 || true
  echo "Off. The app no longer runs in the background or appears on your network."
}

show_status() {
  if answers; then echo "App: running on this Mac at http://127.0.0.1:$port"; else echo "App: not running"; fi
  find_tailscale
  "$tailscale" serve status || true
}

case "${1:-}" in
  on) turn_on ;;
  off) turn_off ;;
  status) show_status ;;
  *) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac

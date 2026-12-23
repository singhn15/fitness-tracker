#!/bin/bash
# Copies the app's settings (goals, plan, weigh-ins, heart rate) to iCloud Drive.
#
#   scripts/backup.sh              back up to iCloud Drive
#   scripts/backup.sh ~/Somewhere  back up to another folder
#
# Each run adds one dated copy and keeps the newest 30. Nothing is copied if the settings
# haven't changed. To restore, copy the one you want over data/profile.json, then run
# `uv run fitness rebuild` in ingest/.

set -euo pipefail
umask 077

root="$(cd "$(dirname "$0")/.." && pwd)"
source="$root/data/profile.json"
dest="${1:-$HOME/Library/Mobile Documents/com~apple~CloudDocs/Fitness backup}"
keep=30

if [ ! -s "$source" ]; then
  echo "Nothing to back up: $source is missing or empty." >&2
  exit 1
fi

mkdir -p "$dest"

# Names sort by date, so the last one is the newest. Only files this script made are considered.
copies=()
for file in "$dest"/profile-[0-9]*.json; do
  [ -e "$file" ] && copies+=("$file")
done

count=${#copies[@]}
if [ "$count" -gt 0 ] && cmp -s "$source" "${copies[$((count - 1))]}"; then
  echo "No changes since the last backup: $(basename "${copies[$((count - 1))]}")"
  exit 0
fi

copy="$dest/profile-$(date +%Y-%m-%d-%H%M%S).json"
cp "$source" "$copy"
cmp -s "$source" "$copy" || { echo "The copy doesn't match the original: $copy" >&2; exit 1; }
echo "Backed up to $copy"

for ((i = 0; i < count + 1 - keep; i++)); do
  rm "${copies[$i]}"
done

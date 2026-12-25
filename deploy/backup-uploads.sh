#!/usr/bin/env bash
# Nightly restic backup of ./data/uploads (run by hausmeister-backup.timer).
# Also records the times of the latest backups in ./data/backups for the app's status page.
set -euo pipefail
cd "$(dirname "$0")"
r() { docker compose run --rm -T restic "$@"; }
# record <name> <ISO time>: replaces the file in one step; the app (uid 1000) reads it.
record() {
  install -d -o 1000 -g 1000 -m 755 data/backups
  printf '%s\n' "$2" > "data/backups/.$1.tmp"
  chmod 644 "data/backups/.$1.tmp"
  mv -f "data/backups/.$1.tmp" "data/backups/$1"
}
r cat config >/dev/null 2>&1 || r init
STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
r backup /data/uploads --tag uploads --host hausmeister
record uploads "$STARTED"
r forget --tag uploads --keep-daily 7 --keep-weekly 4 --keep-monthly 12 --prune
r check --read-data-subset=1/30

# Litestream replicates the database continuously. Ask the bucket for its newest
# file, since local state would not show a failing upload.
DB_TIME=$(docker compose exec -T litestream litestream ltx -config /etc/litestream.yml /data/db/app.sqlite \
  | awk '$1 ~ /^[0-9]+$/ && $5 > newest { newest = $5 } END { print newest }')
[[ -n "$DB_TIME" ]] || { echo "FAIL: no database backup in the bucket" >&2; exit 1; }
record database "$DB_TIME"

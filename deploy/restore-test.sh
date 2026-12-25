#!/usr/bin/env bash
# Monthly restore test: restores the DB from Litestream and the latest restic
# snapshot into a throwaway dir, boots a throwaway app on it, checks /health,
# compares the item count of the live and the restored database and checks that
# every file the restored database references was restored intact.
# Needs as much free disk as data/db and data/uploads use, in RESTORE_DIR
# (default /var/tmp; /tmp may be RAM).
set -euo pipefail
cd "$(dirname "$0")"
RESTORE_DIR=${RESTORE_DIR:-/var/tmp}
NEED_KB=$(($(du -sk --total data/db data/uploads | awk 'END { print $1 }') + 256 * 1024))
FREE_KB=$(df -Pk "$RESTORE_DIR" | awk 'END { print $4 }')
if ((FREE_KB < NEED_KB)); then
  echo "FAIL: $RESTORE_DIR has $((FREE_KB / 1024)) MB free, the restore test needs $((NEED_KB / 1024)) MB (set RESTORE_DIR to a larger disk)" >&2
  exit 1
fi
T=$(mktemp -d "$RESTORE_DIR/hausmeister-restore.XXXXXX"); NAME=hausmeister-restore-$$
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; docker run --rm -v "$T":/t alpine rm -rf /t/db /t/uploads >/dev/null 2>&1 || true; rm -rf "$T"; }
trap cleanup EXIT
# Prefer the exact image the live app container runs (no JSON scraping: compose
# versions differ in key order/shape, and stale containers can expose <none>).
CID=$(docker compose ps -q app 2>/dev/null | head -1)
IMG=${CID:+$(docker inspect --format '{{.Config.Image}}' "$CID" 2>/dev/null)}
if [[ -z "$IMG" ]]; then
  # Fallback: the tag Compose resolves, reading APP_VERSION from .env as systemd
  # does not export it into the script's environment.
  APP_VERSION=${APP_VERSION:-$(sed -n 's/^APP_VERSION=//p' .env | head -1)}
  IMG="ghcr.io/serkonda7/hausmeister:${APP_VERSION:-}"
fi
if [[ -z "$IMG" || "$IMG" == *"<none>"* || "$IMG" == *" "* || "$IMG" == *$'\n'* || "$IMG" == *":" ]]; then
  echo "FAIL: cannot determine a valid app image (got '${IMG:-<empty>}')" >&2
  exit 1
fi
echo "app image: $IMG"

# Row counts come from `hausmeister count` (read-only) inside a container; the image has no shell and no bun.
# /health does not report items (it is public), so items are counted directly.

# Live counts (read-only) to compare against.
LIVE=$(docker compose exec -T app hausmeister count boots)
LIVE_ITEMS=$(docker compose exec -T app hausmeister count items)
echo "live boots: $LIVE, live items: $LIVE_ITEMS"

mkdir -p "$T/db" "$T/uploads"; chmod 777 "$T/db" "$T/uploads"
echo "== Litestream restore"
docker run --rm --user 1000:1000 --env-file .env.backup -v "$PWD/litestream.yml:/etc/litestream.yml:ro" -v "$T/db:/restore" \
  litestream/litestream:0.5.20 restore -config /etc/litestream.yml -o /restore/app.sqlite /data/db/app.sqlite

echo "== restic restore (latest uploads)"
docker compose run --rm -T -v "$T/uploads:/restore" restic restore latest --tag uploads --target /restore
# Start of the latest upload backup (backup-uploads.sh): files added later cannot be in it.
UPLOADS_AT=$(cat data/backups/uploads 2>/dev/null || true)
echo "latest upload backup: ${UPLOADS_AT:-unknown}"

echo "== throwaway app"
# Throwaway secret: the app refuses to start in production without one.
docker run -d --name "$NAME" --network none -e ORIGIN=https://restore.invalid -e DATABASE_PATH=/data/db/app.sqlite \
  -e BETTER_AUTH_SECRET="restore-test-$(head -c 24 /dev/urandom | base64)" \
  -e UPLOAD_DIR=/data/uploads -v "$T/db:/data/db" -v "$T/uploads/data/uploads:/data/uploads:ro" "$IMG" >/dev/null
for i in $(seq 1 20); do
  H=$(docker exec "$NAME" hausmeister healthcheck --print 2>/dev/null) && break
  sleep 1
done
echo "health: ${H:-none}"
BOOTS=$(grep -o '"boots":[0-9]*' <<<"${H:-}" | cut -d: -f2)
REST_ITEMS=$(docker exec "$NAME" hausmeister count items 2>/dev/null || true)
echo "items: live $LIVE_ITEMS, restored ${REST_ITEMS:-?}"

fail=0
grep -q '"ok":true' <<<"${H:-}" || { echo "FAIL: restored app not healthy"; fail=1; }
[[ -n "$BOOTS" && "$BOOTS" -ge "$LIVE" ]] || { echo "FAIL: restored boots ${BOOTS:-?} < live $LIVE"; fail=1; }
# Live was counted before the restore, so the replica holds at least as many
# items (unless items were deleted in between: then run the test again).
[[ "$REST_ITEMS" =~ ^[0-9]+$ && "$REST_ITEMS" -ge "$LIVE_ITEMS" ]] || { echo "FAIL: restored items ${REST_ITEMS:-?} < live $LIVE_ITEMS"; fail=1; }
docker exec "$NAME" hausmeister verify-uploads ${UPLOADS_AT:+--before "$UPLOADS_AT"} \
  || { echo "FAIL: restored database or uploads incomplete"; fail=1; }
[[ $fail -eq 0 ]] && echo "RESTORE TEST OK" || exit 1

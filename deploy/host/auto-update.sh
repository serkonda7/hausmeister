#!/usr/bin/env bash
# Nightly automatic update (run by hausmeister-update.timer as the owner of the checkout).
# Removes images older than the running release, then installs the newest one with
# update.sh. Does nothing while deploy/auto-update.hold exists (README.md "Roll back").
# There is no automatic rollback: the new release may have migrated the database.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
IMAGE=ghcr.io/serkonda7/hausmeister
VERSION_RE='^[0-9]+\.[0-9]+\.[0-9]+$'

if [[ -e auto-update.hold ]]; then
  echo "on hold: remove $PWD/auto-update.hold to resume automatic updates"
  exit 0
fi

# Ask the container, not .env: update.sh writes APP_VERSION before the pull can fail.
# Lists a crash-looping app too (a new release may fix it); one stopped by hand stays stopped.
cid=$(docker compose ps -q app)
[[ -n "$cid" ]] || { echo "app is not running, not updating" >&2; exit 1; }
read -r image state health < <(docker inspect \
  --format '{{.Config.Image}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cid")
current=${image##*:}
[[ "$current" =~ $VERSION_RE ]] || { echo "app runs $image, not a release tag" >&2; exit 1; }

tags=$(git ls-remote --tags --refs origin)
newest=$(sed 's|.*refs/tags/||' <<<"$tags" | { grep -E "$VERSION_RE" || true; } | sort -V | tail -n 1)
[[ -n "$newest" ]] || { echo "no release tag (X.Y.Z) on origin" >&2; exit 1; }

if [[ "$(printf '%s\n' "$current" "$newest" | sort -V | tail -n 1)" == "$current" ]]; then
  # Keep reporting a release that was installed but does not work.
  [[ "$state" == running && "$health" != unhealthy ]] \
    || { echo "$current is installed but $state ($health)" >&2; exit 1; }
  echo "up to date: $current"
  exit 0
fi

# CI publishes the images some minutes after the tag, the app's last. Check before update.sh changes anything.
docker manifest inspect "$IMAGE:$newest" >/dev/null \
  || { echo "cannot find image $IMAGE:$newest: is the Release image workflow still running, or did it fail?" >&2; exit 1; }

# Before the pull, so that the small disk never holds more than two releases.
echo "== remove images older than $current"
docker image ls "$IMAGE" --format '{{.Tag}}' | while read -r tag; do
  version=${tag%-ocr}
  [[ "$version" =~ $VERSION_RE && "$version" != "$newest" && "$version" != "$current" ]] || continue
  docker image rm "$IMAGE:$tag" || echo "WARN: could not remove $IMAGE:$tag" >&2
done

echo "== update $current -> $newest"
./host/update.sh "$newest"

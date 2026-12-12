#!/usr/bin/env bash
# One-command upgrade of a running deployment (README.md "Update"): check out the
# release tag, pin APP_VERSION in .env, pull the prebuilt image, recreate the stack,
# then check HTTPS. Nothing is built here: CI publishes the image on tag push.
#   ./host/update.sh          newest release (v* tag)
#   ./host/update.sh v1.2.0   that release (also how to roll back)
# Expects /opt/hausmeister to be a git checkout; .env, data/ and ts-state/ are
# ignored by git and stay in place.
set -euo pipefail
# The pre-release update.sh re-runs its successor with --skip-pull: treat it as "newest release".
[[ "${1:-}" == "--skip-pull" ]] && shift
self=$(readlink -f "$0")
cd "$(dirname "$self")/../.."

git rev-parse --git-dir >/dev/null 2>&1 \
  || { echo "not a git checkout: clone the repo to /opt/hausmeister first (docs/infra-runbook.md, VPS step 5)" >&2; exit 1; }

# Re-run of the new script after a checkout replaced it (see below).
if [[ "${1:-}" == "--checked-out" ]]; then
  tag=${2:?}
else
  # Local changes would make the checkout fail halfway; untracked files are fine.
  if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    echo "working tree has local changes; commit or discard them first:" >&2
    git status --short --untracked-files=no >&2
    exit 1
  fi
  echo "== fetch"
  git fetch --prune --prune-tags --tags origin
  tag=${1:-$(git tag --list 'v*' --sort=-v:refname | head -1)}
  [[ -n "$tag" ]] || { echo "no release tag (v*) yet: push one to build the image" >&2; exit 1; }
  git rev-parse -q --verify "refs/tags/$tag" >/dev/null || { echo "no such tag: $tag" >&2; exit 1; }

  # The checkout can replace this script, so run the new version instead of the
  # rest of the old one.
  before=$(sha256sum "$self" | cut -d' ' -f1)
  echo "== checkout $tag"
  git -c advice.detachedHead=false checkout --detach "$tag"
  if [[ "$(sha256sum "$self" | cut -d' ' -f1)" != "$before" ]]; then
    echo "update.sh changed, restarting it"
    exec "$self" --checked-out "$tag"
  fi
fi

cd deploy
[[ -f .env ]] || { echo "deploy/.env missing (docs/infra-runbook.md, step 4)" >&2; exit 1; }
if grep -q '^APP_VERSION=' .env; then
  sed -i "s|^APP_VERSION=.*|APP_VERSION=$tag|" .env
else
  printf 'APP_VERSION=%s\n' "$tag" >> .env
fi
echo "== pull $tag"
docker compose pull app
echo "== up"
docker compose up -d --remove-orphans
echo "== check"
if docker compose config --services | grep -qx caddy; then
  domain=$(docker compose exec -T caddy printenv DOMAIN)
  curl -fsS --retry 12 --retry-delay 5 --retry-all-errors --max-time 10 "https://$domain/health" \
    | jq -e '.ok == true' >/dev/null
  echo "https://$domain/health OK"
else
  ./check-tailnet.sh
fi

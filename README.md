# Hausmeister
Self-hosted family asset manager. Server setup: [docs/infra-runbook.md](docs/infra-runbook.md).

Run everything in `/opt/hausmeister/deploy`.

## Release
On your machine, with `main` ready:
```sh
git tag v1.2.0 && git push origin v1.2.0
```

CI builds the image and publishes it as `ghcr.io/serkonda7/hausmeister:v1.2.0` (Actions → _Release image_). Wait for it to finish before updating.

## Update
```sh
./host/update.sh           # newest release
./host/update.sh v1.2.0    # a specific one
```

It checks out the release tag, sets `APP_VERSION` in `.env`, pulls the image and restarts the stack. Nothing is built on the VPS.

## Roll back
```sh
docker compose stop app
cp data/db/app.sqlite.pre-migrate-<time>.bak data/db/app.sqlite   # only if the release migrated
rm -f data/db/app.sqlite-wal data/db/app.sqlite-shm
./host/update.sh <old tag>
```

## First admin
```sh
docker compose logs app | grep bootstrap
```

Open the invite link (valid 24 h, new on each restart) and create the account. Invite others under **Verwaltung → Einladungen**.

## Locked out
```sh
docker compose exec app bun run create-admin-invite --force   # also: --role member|guest, --hours N
```

Open the link and reset the old account under **Verwaltung → Benutzer**.

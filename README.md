# Hausmeister
Self-hosted family asset manager. Server setup: [docs/infra-runbook.md](docs/infra-runbook.md).

Run everything in `/opt/hausmeister/deploy`.

## Update
```sh
./host/update.sh
```

On a 1 GB host, run `sudo bash host/ensure-swap.sh` once first, or the build gets OOM-killed.

## Roll back
```sh
docker compose stop app
cp data/db/app.sqlite.pre-migrate-<time>.bak data/db/app.sqlite   # only if the release migrated
rm -f data/db/app.sqlite-wal data/db/app.sqlite-shm
git checkout <old-sha>
./host/update.sh --skip-pull

# Before the next update
git switch main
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

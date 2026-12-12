# Hausmeister
Self-hosted family asset manager. [Set up a family URL](docs/infra-runbook.md) on your own domain with `ACCESS_MODE=public`. Family members open an invite in their browser, create an account and can add a passkey. Only the server operator needs to configure hosting.

Existing Tailscale installations stay private by default. [Switch an existing installation](docs/infra-runbook.md#switch-from-tailscale-to-a-family-url) before sharing the new URL.

Run everything in `/opt/hausmeister/deploy`.

## Update
```sh
./host/update.sh           # newest release
./host/update.sh v1.2.0    # specific tag
```

It checks out the release tag, sets `APP_VERSION` in `.env`, pulls the image and restarts the stack.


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

Open the invite link (valid 24 h, new on each restart) and create the account. Invite others under **Verwaltung → Benutzer**.


## Locked out
```sh
docker compose exec app bun run create-admin-invite --force   # also: --role member|guest, --hours N
```

Open the link and reset the old account under **Verwaltung → Benutzer**.

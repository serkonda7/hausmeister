# Hausmeister
Self-hosted family asset manager. [Set up a family URL](docs/infra-runbook.md) on your own domain. Family members can accept an invite with [Google](docs/infra-runbook.md#optional-google-login) or a username and password. Anyone can add a passkey. Only the server operator needs to configure hosting.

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
docker compose exec app bun run create-admin-invite --hours 1
```

Open the one-time link in a private browser window within an hour. Production keeps this link out of startup logs. Create the first admin with a unique password and add a passkey so you can still administer the instance during a Google outage. Invite others under **Verwaltung → Benutzer**. Revoke any leftover admin invites there.


## Locked out
```sh
docker compose exec app bun run create-admin-invite --force   # also: --role member|guest, --hours N
```

Open the link and reset the old account under **Verwaltung → Benutzer**. A reset also works for a Google-only account. It sets a local password and ends active sessions. Existing passkeys and Google links remain valid. Disable a compromised account until its sign-in methods are secure.

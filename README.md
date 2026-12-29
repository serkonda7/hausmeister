# Hausmeister
Self-hosted household inventory (**Hausmeister**) and local history map (**Spürnase**).


## Operation

Run all commands in `/opt/hausmeister/deploy`.

## Update
```sh
./host/update.sh           # newest release
./host/update.sh 1.2.0     # specific tag
```

It checks out the release tag, sets `APP_VERSION` in `.env`, pulls the image and restarts the stack.

The server also installs the newest release by itself every night at 04:30, so pushing a release tag is enough. CI publishes the images only if the checks (`.github/workflows/check.yml`, also run on pull requests and `main`) pass on the tagged commit; if they fail, re-run the workflow (flaky failure) or push a fix under a new tag. This needs the timers from `sudo host/install-timers.sh`.

```sh
journalctl -u hausmeister-update -n 50   # what the last runs did
touch auto-update.hold                   # pause automatic updates
rm auto-update.hold                      # resume
```

A failed update is not rolled back. See below.


## Roll back
```sh
touch auto-update.hold   # otherwise the next night installs the newest release again
docker compose stop app
cp data/db/app.sqlite.pre-migrate-<time>.bak data/db/app.sqlite   # only if the release migrated
rm -f data/db/app.sqlite-wal data/db/app.sqlite-shm
./host/update.sh <old tag>
```

Remove `auto-update.hold` once a fixed release is out.


## First admin
```sh
docker compose exec app hausmeister create-admin-invite --hours 1
```

Open the one-time link in a private browser window within an hour. Production keeps this link out of startup logs. Create the first admin with a unique password and add a passkey so you can still administer the instance during a Google outage. Invite others under **Verwaltung → Benutzer**. Revoke any leftover admin invites there.


## Locked out
```sh
docker compose exec app hausmeister create-admin-invite --force   # also: --role ROLE (id or name), --hours N
```

Open the link and reset the old account under **Verwaltung → Benutzer**. A reset also works for a Google-only account. It sets a local password and ends active sessions. Existing passkeys and Google links remain valid. Disable a compromised account until its sign-in methods are secure.

# Hausmeister
Self-hosted household inventory (**Hausmeister**) and local history map (**Spürnase**).


## Operation

Run all commands in `/opt/hausmeister/deploy`.

## Update
```sh
./deploy/host/update.sh    # Optional: provide specific tag, e.g. 1.2.0
```

If the timers are installed, the newest release is deployed every night at 04:30.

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




## AI clients (MCP)
`<url>/api/mcp` is an MCP server for both areas. Each user creates a token under **Mein Konto → KI-Zugriff**, read-only or read and write. The token acts with that user's rights and cannot delete, share or administer. The client must be able to send an `Authorization: Bearer` header; there is no OAuth.

```sh
claude mcp add --transport http hausmeister <ORIGIN>/api/mcp --header "Authorization: Bearer <token>"
```


## First admin
```sh
docker compose exec app hausmeister create-admin-invite --hours 1
```

If locked out, run the same command with `--force`.

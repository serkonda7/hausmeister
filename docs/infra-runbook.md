# Infrastructure runbook
Anyone can reach the login page. Accounts still require an invite.


## 1. Public HTTPS

1. Choose a stable hostname such as `haus.example.org`. After ordering the VPS, point its DNS A record directly to the VPS IPv4 address. Add AAAA only if IPv6 works. Use DNS only, since the app relies on Caddy for client IPs.
2. Allow inbound TCP 80 and 443 in the provider firewall. Docker publishes these ports for Caddy, even with UFW enabled. Keep port 3000 private.
3. [Caddy obtains and renews certificates](https://caddyserver.com/docs/automatic-https) and redirects HTTP to HTTPS. Keep its `caddy_data` volume.


## 2. VPS
1. Order Linux VPS (at least 1 vCPU, 1 GB RAM)
2. Your machine:
   ```sh
   VPS=<public IP>
   ssh-keygen -t ed25519 -f ~/.ssh/strato_vps   # skip if it exists
   ssh-copy-id -i ~/.ssh/strato_vps.pub root@$VPS
   ssh -i ~/.ssh/strato_vps root@$VPS
   ```
3. VPS, as root:
   ```sh
   apt-get update && apt-get -y install sudo
   adduser --gecos "" admin && usermod -aG sudo admin
   install -d -m 700 -o admin -g admin /home/admin/.ssh
   install -m 600 -o admin -g admin /root/.ssh/authorized_keys /home/admin/.ssh/
   id admin   # must be uid=1000
   exit
   ```
4. Your machine (turns off password and root SSH):
   ```sh
   ssh -t -i ~/.ssh/strato_vps admin@$VPS 'sudo -v && echo SUDO_OK'
   scp -i ~/.ssh/strato_vps deploy/host/bootstrap.sh deploy/host/ensure-swap.sh admin@$VPS:
   ssh -t -i ~/.ssh/strato_vps admin@$VPS sudo ./bootstrap.sh admin
   ```
5. VPS, as admin:
   ```sh
   git clone https://github.com/serkonda7/hausmeister.git /opt/hausmeister
   ```
6. Push a `v*` tag and wait for the _Release image_ workflow.


## 3. Backblaze B2
1. Create a private bucket with encryption. Lifecycle: keep prior versions 30 days.
2. _Application Keys_: create a read/write key for this bucket only. Copy keyID and applicationKey (shown once).


## 4. Stack
VPS, in `/opt/hausmeister/deploy`:

```sh
cp .env.example .env && cp .env.backup.example .env.backup && chmod 600 .env .env.backup
sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 48)|" .env
sed -i "s|^RESTIC_PASSWORD=.*|RESTIC_PASSWORD=$(openssl rand -base64 32)|" .env.backup
nano .env          # DOMAIN=haus.example.org (hostname only)
nano .env.backup   # S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
mkdir -p data/db data/uploads && sudo chown -R 1000:1000 data
./host/update.sh     # newest release: sets APP_VERSION, pulls the image, starts the stack
```

The update must report `https://<domain>/health OK`. If it fails, check DNS, the firewall and `docker compose logs caddy`.

Save `.env` and `.env.backup` securely. Create the [first admin](../README.md#first-admin). Use a unique password of at least 12 characters. Open the site on a phone over mobile data, sign in and add a passkey in the account settings. Send each person their own invite from **Verwaltung → Benutzer**.

### Switch from Tailscale to a family URL

This release exposes the login page publicly through Caddy; it no longer supports private Tailscale access. Prepare before upgrading:

1. While the existing installation is still private, set and test a unique password of at least 12 characters for every account, starting with your admin. Revoke outstanding invites.
2. Back up the database and uploads, and securely save the existing `.env`, `.env.backup` and `ts-state/` for rollback. Note the current release tag.
3. Follow [Public HTTPS](#1-public-https) to set up DNS and firewall access. In `/opt/hausmeister/deploy/.env`, set `DOMAIN` to the new hostname. Keep `AUTH_SECRET` and the data directory; remove the obsolete `ACCESS_MODE` and `TS_AUTHKEY` entries.
4. Run `./host/update.sh` with the new release. It replaces the sidecar with Caddy and checks HTTPS. Verify the login over mobile data, register new passkeys, send fresh invites, and replace old bookmarks and QR labels. Passkeys and cookies are tied to the old hostname.
5. To roll back, close public web ports, restore the saved `.env` and `ts-state/`, and follow the [rollback instructions](../README.md#roll-back) using the previous release tag. Restore a pre-migration database snapshot if required.

## 5. Backups
```sh
sudo host/install-timers.sh
sudo systemctl start hausmeister-backup
./restore-test.sh   # must end with "RESTORE TEST OK"
```

After a day, check B2 _Caps & Alerts → Class C → Today_. If it is near 2,500, raise `sync-interval` in `litestream.yml` (e.g. `30m`).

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
6. Push a numeric release tag such as `1.2.0` and wait for the _Release image_ workflow.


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
mkdir -p data/db data/uploads && sudo chown -R 1000:1000 data && chmod 700 data
./host/update.sh     # newest release: sets APP_VERSION, pulls the image, starts the stack
```

The update must report `https://<domain>/health OK`. If it fails, check DNS, the firewall and `docker compose logs caddy`.

Save `.env` and `.env.backup` securely. Create the [first admin](../README.md#first-admin). Use a unique password of at least 12 characters. Open the site on a phone over mobile data, sign in and add a passkey in the account settings. Send each person their own invite from **Verwaltung → Benutzer**.

### Optional Google login

Leave both Google settings empty for local passwords and passkeys only. Set up a local admin first.

1. In [Google Cloud](https://console.cloud.google.com/auth/clients), configure the consent screen for your household. Create a **Web application** OAuth client. For personal Google accounts use an external audience and add family members as test users while testing. Enable two-step verification on Google accounts, especially for admins.
2. Register exactly `https://haus.example.org/api/auth/callback/google` as the authorized redirect URI, replacing the hostname with your `DOMAIN`. Use the same public HTTPS origin throughout. See [Better Auth's Google setup](https://www.better-auth.com/docs/authentication/google).
3. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server's private `deploy/.env`. Keep `AUTH_SECRET` unchanged. Apply the change with `docker compose up -d app`. Setting just one Google value prevents startup.
4. Send a new member their own short-lived invitation privately. Anyone who has the link can claim its role. **Mit Google registrieren** uses the Google display name and assigns a local username without creating a password. Test sign-out and **Mit Google anmelden** in a second browser. A Google account without a link or invite must remain signed out.
5. Existing users sign in as usual, then choose **Mein Konto → Google-Konto verbinden** within ten minutes. Select the intended Google account on shared devices. A match on email alone never grants access. The app associates the [Google subject identifier](https://developers.google.com/identity/openid-connect/openid-connect) with one local user and discards provider tokens.

To disconnect Google, sign in again and select **Verbindung trennen**. This option requires a local password. An admin can set one under **Verwaltung → Benutzer**. Before turning Google off for the whole instance, verify each member has a working alternative. Clear both variables and run `docker compose up -d app`. Existing links are preserved if you turn it back on.

### Before sharing the URL

- Keep the app behind Caddy. Only the proxy should supply forwarded client IPs. After updating an existing Caddyfile, run `docker compose up -d --force-recreate caddy` to refresh its bind mount. Leave request logging off or redact invite paths and callback queries.
- Check `docker compose ps`, then run `curl -fsS https://haus.example.org/health` with your hostname. Check the HTTPS certificate and the HTTP redirect. Verify `/api/v1/me` returns 401 when signed out. The app uses one process for its in-memory login limits.
- Complete the restore drill below before storing family data. Monitor disk space, failed backup timers and HTTPS availability. Repeat the checks after upgrades.

## 5. Backups and automatic updates
```sh
sudo host/install-timers.sh
sudo systemctl start hausmeister-backup
./restore-test.sh   # must end with "RESTORE TEST OK"
```

The restore test checks that every file the restored database references came back intact. It needs as much free disk as `data/` uses. It restores into `/var/tmp`; set `RESTORE_DIR` to use another disk.

`install-timers.sh` also turns on the nightly [automatic update](../README.md#update). Run it again after a release changes it.

The nightly job also records when files and database were last backed up. Admins see both under **Verwaltung → Status**.

After a day, check B2 _Caps & Alerts → Class C → Today_. If it is near 2,500, raise `sync-interval` in `litestream.yml` (e.g. `30m`).

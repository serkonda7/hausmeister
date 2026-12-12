# Infrastructure runbook
For browser access from anywhere, use **public** mode. Anyone can reach the login page. Accounts still require an invite. For a private installation, use **tailnet** mode (the default when `ACCESS_MODE` is absent).

Already running Hausmeister? [Switch from Tailscale to a family URL](#switch-from-tailscale-to-a-family-url).


## 1. Choose access

### Public HTTPS

1. Choose a stable hostname such as `haus.example.org`. After ordering the VPS, point its DNS A record directly to the VPS IPv4 address. Add AAAA only if IPv6 works. Use DNS only, since the app relies on Caddy for client IPs.
2. Allow inbound TCP 80 and 443 in the provider firewall. Docker publishes these ports for Caddy, even with UFW enabled. Keep port 3000 private.
3. [Caddy obtains and renews certificates](https://caddyserver.com/docs/automatic-https) and redirects HTTP to HTTPS. Keep its `caddy_data` volume. Skip the tailnet instructions.

### Private Tailscale Serve

1. _DNS_: rename the tailnet now if you want a readable name. It ends up in every URL, QR label and passkey, so it can't change later.
2. _DNS_: enable **MagicDNS** and **HTTPS Certificates**.
3. _Access controls_: paste `deploy/host/tailscale-policy.hujson`, replace the example logins, save (tests must pass).
4. _Settings → Keys_: generate an auth key: not reusable, pre-approved, tag `tag:hausmeister`, expiry 1 day.
5. _Machines_: delete any old `hausmeister` node.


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
nano .env          # public: ACCESS_MODE=public and DOMAIN=haus.example.org (hostname only)
                   # private: ACCESS_MODE=tailnet, DOMAIN and TS_AUTHKEY
nano .env.backup   # S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
mkdir -p data/db data/uploads ts-state && sudo chown -R 1000:1000 data
./host/update.sh     # newest release: sets APP_VERSION, pulls the image, starts the stack
```

For public access, the update must report `https://<domain>/health OK`. If it fails, check DNS, the firewall and `docker compose logs caddy`. For private access, clear `TS_AUTHKEY` in `.env` after the tailnet check passes.

Save `.env` and `.env.backup` securely, along with `ts-state/` for private installs. Create the [first admin](../README.md#first-admin). In public mode use a unique password of at least 15 characters. Open the site on a phone over mobile data, sign in and add a passkey in the account settings. Send each person their own invite from **Verwaltung → Benutzer**.


### Switch from Tailscale to a family URL

1. While still private, set and test a unique password of at least 15 characters for every account, starting with your admin. Public mode rejects shorter passwords even on existing accounts. Passkeys and browser cookies from the old hostname will not sign you in on the new one.
2. Follow [Public HTTPS](#public-https). Back up your data and keep the old `.env` and `ts-state/` for rollback. Revoke outstanding invites before switching.
3. In `/opt/hausmeister/deploy`, set `ACCESS_MODE=public` and `DOMAIN=haus.example.org` in `.env`, using your hostname. Keep `AUTH_SECRET` and the data directory. Run `./host/update.sh` with a release that includes public mode. It replaces the Tailscale sidecar with Caddy and checks HTTPS.
4. Sign in over mobile data, register new passkeys, send fresh invites and replace old bookmarks and QR labels. Host-level Tailscale SSH can stay in place for administration.
5. To revert, restore the private settings and run `docker compose up -d --remove-orphans && ./check-tailnet.sh`. Close public web ports in the provider firewall before rolling back to a release without public mode.


## 5. Backups
```sh
sudo host/install-timers.sh
sudo systemctl start hausmeister-backup
./restore-test.sh   # must end with "RESTORE TEST OK"
```

After a day, check B2 _Caps & Alerts → Class C → Today_. If it is near 2,500, raise `sync-interval` in `litestream.yml` (e.g. `30m`).


## 6. Optional private SSH for the operator
Only the operator needs Tailscale for this step. Verify the tailnet policy permits SSH to the host before closing public SSH.
```sh
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up --ssh --hostname hausmeister-host
```

From a tailnet device: `ssh admin@hausmeister-host`. If that works, run `sudo ufw delete allow OpenSSH` there.

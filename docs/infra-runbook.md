# Infrastructure runbook

Sets up `https://hausmeister.<tailnet>.ts.net`, reachable only over Tailscale. 🧑 = manual step in web UI.

## 1. Tailscale 🧑

1. _DNS_: rename the tailnet now if you want a readable name. It ends up in every URL, QR label and passkey, so it can't change later.
2. _DNS_: enable **MagicDNS** and **HTTPS Certificates**.
3. _Access controls_: paste `deploy/host/tailscale-policy.hujson`, replace the example logins, save (tests must pass).
4. _Settings → Keys_: generate an auth key: not reusable, pre-approved, tag `tag:hausmeister`, expiry 1 day.
5. _Machines_: delete any old `hausmeister` node.

## 2. VPS

1. 🧑 Order a Strato VPS Linux (2 vCPU, 2–4 GB, Debian 13). Note the root password and IPv4.
2. Laptop:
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
4. Laptop (turns off password and root SSH):
   ```sh
   ssh -t -i ~/.ssh/strato_vps admin@$VPS 'sudo -v && echo SUDO_OK'
   scp -i ~/.ssh/strato_vps deploy/host/bootstrap.sh deploy/host/ensure-swap.sh admin@$VPS:
   ssh -t -i ~/.ssh/strato_vps admin@$VPS sudo ./bootstrap.sh admin
   ```
5. VPS, as admin:
   ```sh
   git clone https://github.com/serkonda7/hausmeister.git /opt/hausmeister
   ```
6. 🧑 There must be a release: push a `v*` tag ([README](../README.md#release)) and wait for the _Release image_ workflow. After the first one, open the package on GitHub (_Packages → hausmeister → Package settings_) and set its visibility to **public**, so the VPS can pull without credentials. To keep it private instead, run `docker login ghcr.io -u <github user>` on the VPS with a classic token that has only `read:packages`.

## 3. Backblaze B2 🧑

1. Create a private bucket with encryption. Lifecycle: keep prior versions 30 days.
2. _Application Keys_: create a read/write key for this bucket only. Copy keyID and applicationKey (shown once).

## 4. Stack

VPS, in `/opt/hausmeister/deploy`:

```sh
cp .env.example .env && cp .env.backup.example .env.backup && chmod 600 .env .env.backup
sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 48)|" .env
sed -i "s|^RESTIC_PASSWORD=.*|RESTIC_PASSWORD=$(openssl rand -base64 32)|" .env.backup
nano .env          # DOMAIN, TS_AUTHKEY
nano .env.backup   # S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
mkdir -p data/db data/uploads ts-state && sudo chown -R 1000:1000 data
./host/update.sh     # newest release: sets APP_VERSION, pulls the image, starts the stack
sed -i 's|^TS_AUTHKEY=.*|TS_AUTHKEY=|' .env
./check-tailnet.sh   # must be all green; the first run can take a minute (update.sh already ran it once)
```

Save `.env`, `.env.backup` and `ts-state/` in your password manager. Then create the [first admin](../README.md#first-admin).

### Moving an existing stack from Caddy to Tailscale Serve

`./host/update.sh` removes the old `caddy` container (`--remove-orphans`) and `./check-tailnet.sh` must be green afterwards.
Then delete the leftover volumes: `docker volume rm hausmeister_caddy_data hausmeister_caddy_config hausmeister_ts_socket`.

## 5. Backups

```sh
sudo host/install-timers.sh
sudo systemctl start hausmeister-backup
./restore-test.sh   # must end with "RESTORE TEST OK"
```

After a day, check B2 _Caps & Alerts → Class C → Today_. If it is near 2,500, raise `sync-interval` in `litestream.yml` (e.g. `30m`).

## 6. Close public SSH

```sh
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up --ssh --hostname hausmeister-host
```

From a tailnet device: `ssh admin@hausmeister-host`. If that works, run `sudo ufw delete allow OpenSSH` there.

## Done when

- [ ] `./check-tailnet.sh` is green
- [ ] A phone with Tailscale on opens the app with a valid lock; with Tailscale off it doesn't load
- [ ] `nmap -Pn <VPS IP>` from outside finds nothing open
- [ ] `./restore-test.sh` passes and `systemctl list-timers 'hausmeister-*'` lists both timers

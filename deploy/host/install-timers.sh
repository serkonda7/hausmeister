#!/usr/bin/env bash
# Installs nightly upload backup, nightly app update + monthly restore test as systemd timers.
#   sudo ./install-timers.sh   (expects the repo at /opt/hausmeister)
set -euo pipefail
D=/opt/hausmeister/deploy
# The update runs as the owner of the checkout: git refuses to work in another user's repository.
OWNER=$(stat -c %U "$D")
# The jobs take turns by locking the deploy directory.
LOCK="/usr/bin/flock --close $D"
cat > /etc/systemd/system/hausmeister-backup.service <<UNIT
[Unit]
Description=Hausmeister restic backup of uploads
After=docker.service
[Service]
Type=oneshot
WorkingDirectory=$D
ExecStart=$LOCK $D/backup-uploads.sh
UNIT
cat > /etc/systemd/system/hausmeister-backup.timer <<'UNIT'
[Unit]
Description=Nightly Hausmeister upload backup
[Timer]
OnCalendar=*-*-* 03:30:00 Europe/Berlin
RandomizedDelaySec=15m
Persistent=true
[Install]
WantedBy=timers.target
UNIT
cat > /etc/systemd/system/hausmeister-update.service <<UNIT
[Unit]
Description=Hausmeister update to the newest release
Wants=network-online.target
After=docker.service network-online.target
[Service]
Type=oneshot
User=$OWNER
WorkingDirectory=$D
ExecStart=$LOCK $D/host/auto-update.sh
# Includes waiting for the lock. A hanging update must not block the next backup.
TimeoutStartSec=2h
UNIT
cat > /etc/systemd/system/hausmeister-update.timer <<'UNIT'
[Unit]
Description=Nightly Hausmeister update
[Timer]
OnCalendar=*-*-* 04:30:00 Europe/Berlin
Persistent=true
[Install]
WantedBy=timers.target
UNIT
cat > /etc/systemd/system/hausmeister-restore-test.service <<UNIT
[Unit]
Description=Hausmeister monthly restore test
After=docker.service hausmeister-backup.service
[Service]
Type=oneshot
WorkingDirectory=$D
ExecStart=$LOCK $D/restore-test.sh
UNIT
cat > /etc/systemd/system/hausmeister-restore-test.timer <<'UNIT'
[Unit]
Description=Monthly Hausmeister restore test
[Timer]
OnCalendar=*-*-01 05:00:00 Europe/Berlin
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now hausmeister-backup.timer hausmeister-update.timer hausmeister-restore-test.timer
systemctl list-timers 'hausmeister-*'

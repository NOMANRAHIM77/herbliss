#!/bin/bash
# The Herbliss: every 6 hours a copy of the shop database goes to private Oracle storage. Safe to run again.
# Reads MONGO_ADMIN_PASS, MONGO_BACKUP_PASS and BACKUP_UPLOAD_URL from standard input.
set -euo pipefail
umask 077
while IFS='=' read -r k v; do case "$k" in MONGO_ADMIN_PASS|MONGO_BACKUP_PASS|BACKUP_UPLOAD_URL) export "$k=$v";; esac; done
: "${MONGO_ADMIN_PASS:?}" "${MONGO_BACKUP_PASS:?}" "${BACKUP_UPLOAD_URL:?}"
export HOME=/root

# This database login can read the shop's data and nothing else.
mongosh --quiet --norc --eval '
  db.getSiblingDB("admin").auth("admin", process.env.MONGO_ADMIN_PASS);
  const d = db.getSiblingDB("herbliss"), u = { pwd: process.env.MONGO_BACKUP_PASS, roles: [{ role: "read", db: "herbliss" }] };
  d.getUser("herbliss_backup") ? d.updateUser("herbliss_backup", u) : d.createUser({ user: "herbliss_backup", ...u });' >/dev/null
printf 'uri: "mongodb://herbliss_backup:%s@127.0.0.1:27017/herbliss?authSource=herbliss"\n' "$MONGO_BACKUP_PASS" > /etc/herbliss/backup-db.yaml
printf '%s' "$BACKUP_UPLOAD_URL" > /etc/herbliss/backup-upload-url

# Mail settings for the failure notice, taken from the shop's own settings.
env_of() { grep -m1 "^$1=" /etc/herbliss/app.env | cut -d= -f2- | sed -E "s/^'(.*)'\$/\1/; s/^\"(.*)\"\$/\1/" | sed 's/[\\"]/\\&/g'; }
{ printf 'url = "smtp://%s:%s"\nssl-reqd\n' "$(env_of SMTP_HOST)" "$(env_of SMTP_PORT)"
  printf 'user = "%s:%s"\n' "$(env_of SMTP_USER)" "$(env_of SMTP_PASS)"
  printf 'mail-from = "%s"\nmail-rcpt = "%s"\n' "$(env_of EMAIL_FROM)" "$(env_of STORE_CONTACT_EMAIL)"; } > /etc/herbliss/alert-mail.conf
printf 'From: The Herbliss <%s>\nTo: <%s>\n' "$(env_of EMAIL_FROM)" "$(env_of STORE_CONTACT_EMAIL)" > /etc/herbliss/alert-mail.head

cat > /usr/local/bin/herbliss-backup <<'RUN'
#!/bin/bash
# Copies the shop database to private Oracle storage. Started by herbliss-backup.timer.
set -euo pipefail
file=$(mktemp /var/tmp/shop.XXXXXX)
# The random part keeps old copies safe: nobody can overwrite a name they cannot guess.
name="herbliss-$(date -u +%Y%m%d-%H%M%S)-$(openssl rand -hex 12).archive.gz"
mongodump --config="$CREDENTIALS_DIRECTORY/db" --gzip --archive="$file" --quiet
gzip -t "$file"
size=$(stat -c %s "$file")
[ "$size" -gt 500 ] || { echo "backup file is too small: $size bytes" >&2; exit 1; }
printf 'url = "%s%s"\nupload-file = "%s"\n' "$(cat "$CREDENTIALS_DIRECTORY/upload-url")" "$name" "$file" |
  curl -K - --fail --silent --show-error --retry 5 --retry-delay 15 --retry-all-errors --max-time 900
echo "backup saved: $size bytes"
RUN
cat > /usr/local/bin/herbliss-backup-failed <<'RUN'
#!/bin/bash
# Tells the store by email that a backup did not work.
set -euo pipefail
mail=$(mktemp)
{ cat "$CREDENTIALS_DIRECTORY/head"
  printf 'Date: %s\nMessage-ID: <%s@theherbliss.com>\nSubject: Shop backup failed\nContent-Type: text/plain; charset=utf-8\n\n' "$(date -R)" "$(openssl rand -hex 16)"
  printf 'The automatic backup of the shop did not work on %s (Pakistan time).\n\nThe shop itself is still working. Older backups are safe.\nPlease ask your developer to check the server with this command:\n\n  journalctl -u herbliss-backup\n' "$(TZ=Asia/Karachi date '+%-d %B %Y, %H:%M')"; } > "$mail"
curl -K "$CREDENTIALS_DIRECTORY/mail" --silent --show-error --retry 3 --retry-delay 20 --max-time 120 --upload-file "$mail"
RUN
chmod 755 /usr/local/bin/herbliss-backup /usr/local/bin/herbliss-backup-failed

unit() { cat > "/etc/systemd/system/$1"; chmod 644 "/etc/systemd/system/$1"; }
unit herbliss-backup.service <<'UNIT'
[Unit]
Description=Copy the shop database to private Oracle storage
After=network-online.target mongod.service
Wants=network-online.target
OnFailure=herbliss-backup-failed.service
[Service]
Type=oneshot
DynamicUser=yes
LoadCredential=db:/etc/herbliss/backup-db.yaml
LoadCredential=upload-url:/etc/herbliss/backup-upload-url
ExecStart=/usr/local/bin/herbliss-backup
PrivateTmp=yes
ProtectHome=yes
Nice=10
TimeoutStartSec=30min
UNIT
unit herbliss-backup-failed.service <<'UNIT'
[Unit]
Description=Email the store that a backup failed
[Service]
Type=oneshot
DynamicUser=yes
LoadCredential=mail:/etc/herbliss/alert-mail.conf
LoadCredential=head:/etc/herbliss/alert-mail.head
ExecStart=/usr/local/bin/herbliss-backup-failed
PrivateTmp=yes
ProtectHome=yes
UNIT
unit herbliss-backup.timer <<'UNIT'
[Unit]
Description=Back up the shop database every 6 hours
[Timer]
OnCalendar=*-*-* 01/6:10:00 UTC
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable -q --now herbliss-backup.timer
echo "backup timer on; next run: $(TZ=Asia/Karachi systemctl show herbliss-backup.timer -p NextElapseUSecRealtime --value)"

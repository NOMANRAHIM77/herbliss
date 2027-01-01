#!/bin/bash
# The Herbliss: one-time server setup for Ubuntu 24.04 (Arm or x86). Safe to run again.
set -euo pipefail
exec > >(tee -a /var/log/herbliss-setup.log) 2>&1
export DEBIAN_FRONTEND=noninteractive
echo "== start $(date -u +%FT%TZ) $(uname -m)"
# The fixed public address is attached just after boot, so wait for the internet.
for _ in $(seq 1 100); do curl -fsS -o /dev/null --max-time 5 https://deb.nodesource.com/ && break; sleep 3; done

# Swap, so a build can't run the server out of memory.
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Oracle's image rejects everything except SSH. Allow the web ports before that rule.
for port in 80 443; do
  if ! iptables -C INPUT -p tcp -m conntrack --ctstate NEW --dport "$port" -j ACCEPT 2>/dev/null; then
    line=$(iptables -L INPUT -n --line-numbers | awk '$2=="REJECT"{print $1; exit}')
    iptables -I INPUT "${line:-1}" -p tcp -m conntrack --ctstate NEW --dport "$port" -j ACCEPT
  fi
done
netfilter-persistent save

# Node.js 24 and the Caddy web server from their signed package sources.
install -d -m 755 /etc/apt/keyrings
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/caddy.gpg
echo 'deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main' > /etc/apt/sources.list.d/nodesource.list
echo 'deb [signed-by=/etc/apt/keyrings/caddy.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main' > /etc/apt/sources.list.d/caddy.list
apt-get update
apt-get install -y nodejs caddy unattended-upgrades

# The shop runs as its own user that can't log in. Its settings are readable only by root and the service.
id herbliss >/dev/null 2>&1 || useradd --system --home-dir /srv/herbliss --shell /usr/sbin/nologin herbliss
install -d -o herbliss -g herbliss -m 755 /srv/herbliss /srv/herbliss/releases
install -d -o root -g herbliss -m 750 /etc/herbliss
cat > /etc/systemd/system/herbliss.service <<'UNIT'
[Unit]
Description=The Herbliss shop
After=network-online.target
Wants=network-online.target
[Service]
User=herbliss
WorkingDirectory=/srv/herbliss/current
EnvironmentFile=/etc/herbliss/app.env
Environment=NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3000
Restart=always
RestartSec=3
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/srv/herbliss
[Install]
WantedBy=multi-user.target
UNIT
# Plain HTTP until the domain points here; the secure setup is written after that.
printf ':80 {\n\treverse_proxy 127.0.0.1:3000\n}\n' > /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable herbliss
systemctl restart caddy

# Security updates install themselves; restarts, when needed, happen at 03:30 Pakistan time.
cat > /etc/apt/apt.conf.d/52herbliss <<'CONF'
Unattended-Upgrade::Origins-Pattern { "site=deb.nodesource.com"; "site=dl.cloudsmith.io"; };
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "22:30";
CONF
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
echo "node $(node -v), $(caddy version | cut -d' ' -f1)"
touch /var/lib/herbliss-setup.done
echo "== done $(date -u +%FT%TZ)"

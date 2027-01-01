#!/bin/bash
# The Herbliss: MongoDB on the shop server, reachable only from the server itself. Safe to run again.
# Reads MONGO_ADMIN_PASS and MONGO_APP_PASS from standard input.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive HOME=/root
while IFS='=' read -r k v; do case "$k" in MONGO_ADMIN_PASS|MONGO_APP_PASS) export "$k=$v";; esac; done
: "${MONGO_ADMIN_PASS:?}" "${MONGO_APP_PASS:?}"
if ! command -v mongod >/dev/null; then
  curl -fsSL https://pgp.mongodb.com/server-8.0.asc | gpg --dearmor --yes -o /etc/apt/keyrings/mongodb-8.0.gpg
  echo 'deb [arch=amd64,arm64 signed-by=/etc/apt/keyrings/mongodb-8.0.gpg] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse' > /etc/apt/sources.list.d/mongodb.list
  apt-get update -qq
  apt-get install -y -qq mongodb-org-server mongodb-mongosh mongodb-org-tools >/dev/null
fi
[ -f /etc/mongod.key ] || { (umask 077; openssl rand -base64 756 > /etc/mongod.key); }
chown mongodb:mongodb /etc/mongod.key; chmod 400 /etc/mongod.key
cat > /etc/mongod.conf <<'CONF'
storage:
  dbPath: /var/lib/mongodb
  wiredTiger:
    engineConfig:
      cacheSizeGB: 0.75
systemLog:
  destination: file
  logAppend: true
  logRotate: reopen
  path: /var/log/mongodb/mongod.log
net:
  bindIp: 127.0.0.1
  port: 27017
replication:
  replSetName: rs0
security:
  authorization: enabled
  keyFile: /etc/mongod.key
CONF
printf '/var/log/mongodb/*.log {\n weekly\n rotate 4\n compress\n missingok\n notifempty\n postrotate\n  systemctl kill -s USR1 mongod\n endscript\n}\n' > /etc/logrotate.d/mongod
systemctl enable -q mongod; systemctl restart mongod
for _ in $(seq 1 40); do (exec 3<>/dev/tcp/127.0.0.1/27017) 2>/dev/null && break; sleep 0.5; done
M='mongosh --quiet --norc'
AS_ADMIN='db.getSiblingDB("admin").auth("admin", process.env.MONGO_ADMIN_PASS);'
if ! $M --eval "$AS_ADMIN" >/dev/null 2>&1; then
  $M --eval 'try { rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] }) } catch (e) { if (e.codeName !== "AlreadyInitialized") throw e }' >/dev/null
  for _ in $(seq 1 40); do [ "$($M --eval 'db.hello().isWritablePrimary' 2>/dev/null)" = true ] && break; sleep 0.5; done
  $M --eval 'db.getSiblingDB("admin").createUser({ user: "admin", pwd: process.env.MONGO_ADMIN_PASS, roles: ["root"] })' >/dev/null
fi
# The shop's login can only use the shop's own database.
$M --eval "$AS_ADMIN"' const d = db.getSiblingDB("herbliss"); d.getUser("herbliss") ? d.updateUser("herbliss", { pwd: process.env.MONGO_APP_PASS }) : d.createUser({ user: "herbliss", pwd: process.env.MONGO_APP_PASS, roles: [{ role: "readWrite", db: "herbliss" }] })' >/dev/null
$M --eval "$AS_ADMIN"' print("database " + db.version() + ", replica set " + rs.status().set + " " + rs.status().members[0].stateStr + ", shop user ready: " + !!db.getSiblingDB("herbliss").getUser("herbliss"))' | tail -1
echo "without a password: $($M --eval 'try { db.getSiblingDB("herbliss").getCollectionNames(); "ALLOWED" } catch (e) { e.codeName }' 2>/dev/null | tail -1)"
echo "listening on: $(ss -ltnH 'sport = :27017' | awk '{print $4}' | tr '\n' ' ')"

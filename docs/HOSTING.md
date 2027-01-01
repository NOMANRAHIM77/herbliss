# Hosting

The shop runs at **https://theherbliss.com** on one Oracle Cloud server in Dubai.
The older Vercel and Render setup in [DEPLOYMENT.md](DEPLOYMENT.md) is not used.

| Part     | Where it is                                                                |
| -------- | -------------------------------------------------------------------------- |
| Domain   | GoDaddy. The `A` record points to the server's fixed address.              |
| Web      | Caddy. It also gets and renews the HTTPS certificate by itself.            |
| Shop     | Next.js as the service `herbliss`, storefront and API together.            |
| Database | MongoDB on the same server. It can't be reached from the internet.         |
| Email    | Oracle Email Delivery, sent from `orders@theherbliss.com`.                 |
| Backups  | Every 6 hours to a private Oracle storage bucket. Kept for 30 days.        |
| Updates  | Security updates install themselves. Restarts happen at 03:30 in Pakistan. |

## Publish a new version

```
node deploy/publish.mjs
```

This sends the code in this folder, builds it on the server, and switches to it.
If the build or the start fails, the old version stays live. To undo the last publish:

```
node deploy/publish.mjs --back
```

`.env` is never sent. The server has its own settings in `/etc/herbliss/app.env`.
After changing them, run `sudo systemctl restart herbliss`.

## Private files on the setup PC

These are not in Git. **Keep a safe copy of them.** Without them you can't publish.

- `~/.oci/`: Oracle API key, sign-in code for the phone app, and the server's passwords
- `~/.ssh/herbliss_server` and `~/.ssh/herbliss_known_hosts`: server login

Only one PC at a time can log in to the server. The publish command allows the current PC.

## Look at the server

```
ssh -i ~/.ssh/herbliss_server -o UserKnownHostsFile=~/.ssh/herbliss_known_hosts ubuntu@193.123.83.236
```

- Shop messages: `sudo journalctl -u herbliss -n 50`
- Backup messages: `sudo journalctl -u herbliss-backup -n 20`
- Back up now: `sudo systemctl start herbliss-backup`

The store gets an email if a backup fails.

## Restore a backup

1. In Oracle, open **Storage → Buckets → herbliss-backups** and download the newest file.
2. Copy it to the server as `shop.archive.gz`.
3. Restore it into a test database first, and check it:

   ```
   mongorestore --uri "mongodb://admin@127.0.0.1:27017/?authSource=admin" --gzip --archive=shop.archive.gz --nsFrom "herbliss.*" --nsTo "restore_test.*"
   ```

4. To replace the live data, stop the shop, then run the same command with `--drop` and without the two `--ns` options. Start the shop again.

The command asks for the password. It is `MONGO_ADMIN_PASS` in `~/.oci/herbliss-server.env`.

## Move to another server

The first server uses Oracle's 30-day trial credit, which ends around **31 January 2027**.
Oracle's always-free Arm servers were full in Dubai on 1 January 2027. To move:

1. Create an Ubuntu 24.04 server in the `herbliss-web` subnet with `deploy/server/setup.sh` as its start-up script. Always-free is `VM.Standard.A1.Flex`, up to 2 CPUs and 12 GB. Use 4 GB, because Oracle can take back a free server that looks unused.
2. Run `deploy/server/database.sh` on it with the passwords from `herbliss-server.env`.
3. Copy `/etc/herbliss` and `/etc/caddy/Caddyfile` from the old server.
4. Upload the code and build it there. An Arm server can't use files built on the old one.
5. Stop the shop on the old server, then copy the database with `mongodump` and `mongorestore`.
6. Move the reserved address `herbliss-ip` to the new server. The domain then needs no change, but replace the line in `~/.ssh/herbliss_known_hosts` with the new server's key.
7. Run `deploy/server/backup.sh`, place a test order, and only then delete the old server.

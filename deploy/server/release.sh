#!/bin/bash
# Runs on the server as root, sent by deploy/publish.mjs.
#   build <name>   build the uploaded code while the live shop keeps running
#   switch <name>  make it live, and undo that if the shop does not start
#   back           return to the version that was live before
set -euo pipefail
root=/srv/herbliss
site=https://theherbliss.com
action=${1:-}
name=${2:-}

fail() { echo "$1" >&2; exit 1; }
named() { basename "$(readlink "$root/$1")" 2>/dev/null || true; }
valid() { [[ "$1" =~ ^[0-9]{8}-[0-9]{6}$ ]] && [ -d "$root/releases/$1" ]; }
healthy() {
  for _ in $(seq 1 40); do
    curl -fsS -m 3 -o /dev/null http://127.0.0.1:3000/api/health 2>/dev/null && return 0
    sleep 0.5
  done
  return 1
}
use() {
  ln -sfn "$root/releases/$1" "$root/current"
  systemctl restart herbliss
  healthy
}

live=$(named current)
case "$action" in
  build)
    valid "$name" || fail "Unknown version."
    # Standard input is this script, so the build must not read from it.
    if ! systemd-run --quiet --wait --pipe --collect --uid=herbliss --gid=herbliss \
      --working-directory="$root/releases/$name" --setenv=HOME="$root" \
      --setenv=NEXT_PUBLIC_APP_URL="$site" --setenv=NEXT_TELEMETRY_DISABLED=1 \
      bash -c 'set -e; npm ci --include=dev --no-audit --no-fund --loglevel=error; npm run build; npm prune --omit=dev --no-audit --no-fund --loglevel=error; touch .build-ok' </dev/null; then
      rm -rf "${root:?}/releases/$name"
      fail "The build failed. The live shop was not changed."
    fi
    ;;
  switch)
    valid "$name" && [ -f "$root/releases/$name/.build-ok" ] || fail "This version is not built."
    if ! use "$name"; then
      journalctl -u herbliss -n 15 --no-pager -o cat >&2
      use "$live" || fail "The new version did not start, and the old one is not answering either."
      fail "The new version did not start, so the old one is live again."
    fi
    [ "$live" = "$name" ] || ln -sfn "$root/releases/$live" "$root/previous"
    # Keep the three newest versions, and always the live one and the one before it.
    for old in $(find "$root/releases" -mindepth 1 -maxdepth 1 -printf '%f\n' | sort -r | tail -n +4); do
      [ "$old" = "$(named current)" ] || [ "$old" = "$(named previous)" ] || ! valid "$old" || rm -rf "${root:?}/releases/$old"
    done
    echo "Live version: $name"
    ;;
  back)
    before=$(named previous)
    valid "$before" || fail "There is no version to go back to."
    use "$before" || { use "$live" || true; fail "The version before did not start, so nothing was changed."; }
    ln -sfn "$root/releases/$live" "$root/previous"
    echo "Live version: $before"
    ;;
  *) fail "Use build, switch or back." ;;
esac

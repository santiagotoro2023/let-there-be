#!/usr/bin/env bash
# Tries deploy/add-agent.sh for real, on a fresh Debian 13 with systemd inside a container: set up
# NGINX with the agent, renew the agent, and renew it with one that does not start. Needs Docker, the
# internet, and about a minute. scripts/build-agent.sh comes before.
set -euo pipefail
cd "$(dirname "$0")/.."

box=let-there-be-add-agent-test
work=$(mktemp --directory)
trap 'docker rm --force --volumes "$box" >/dev/null 2>&1; rm --recursive --force "$work"' EXIT
step() { printf '\n== %s\n' "$*"; }
wrong() {
  echo "WRONG: $*" >&2
  docker exec "$box" journalctl --no-pager -u let-there-be-agent | tail -20 >&2 || true
  exit 1
}
on() { docker exec "$box" bash -c "$1"; }

arch=$(docker version --format '{{.Server.Arch}}')
cp "agent/dist/let-there-be-agent-$arch" "$work/good"
printf '#!/bin/sh\nexit 1\n' >"$work/broken"
# The values that Let There Be puts below the first line.
script() { # name of the program, further lines
  local sum
  sum=$(sha256sum "$work/$1" | cut --delimiter ' ' --fields 1)
  {
    head -1 deploy/add-agent.sh
    printf "module=nginx\nasked=yes\nprogram=/root/%s\nsum_amd64=%s\nsum_arm64=%s\n%s\n" "$1" "$sum" "$sum" "$2"
    tail -n +2 deploy/add-agent.sh
  } >"$work/install"
  docker cp --quiet "$work/install" "$box:/root/install"
}

step 'A fresh Debian 13'
docker build --quiet --tag "$box" - <<'TEXT' >/dev/null
FROM debian:trixie
RUN apt-get update && apt-get install --yes --no-install-recommends ca-certificates systemd systemd-sysv
CMD ["/sbin/init"]
TEXT
docker run --detach --name "$box" --privileged --cgroupns private --tmpfs /run --tmpfs /tmp "$box" >/dev/null
for _ in $(seq 60); do
  sleep 1
  state=$(on 'systemctl is-system-running' 2>/dev/null) || true
  [[ $state =~ ^(running|degraded)$ ]] && break
done
docker cp --quiet "$work/good" "$box:/root/good"
docker cp --quiet "$work/broken" "$box:/root/broken"

key='cat /var/lib/let-there-be-agent/* 2>/dev/null | sha256sum'
answers() { on 'curl --silent --insecure --output /dev/null https://127.0.0.1:9443/'; }

step 'Nothing to renew'
script good 'renew=yes'
on 'bash /root/install' >"$work/said" 2>&1 && wrong 'renews what is not there'
grep --quiet 'no agent on this machine' "$work/said" || wrong "$(tail -3 "$work/said")"

step 'Set up'
script good 'report_to=/root/report'
on 'bash /root/install' >"$work/said" 2>&1 || wrong "$(tail -5 "$work/said")"
answers || wrong 'no answer'
before=$(on "$key")

step 'Renew it'
script good 'renew=yes'
on 'bash /root/install' >"$work/said" 2>&1 || wrong "$(tail -5 "$work/said")"
answers || wrong 'no answer'
[ "$(on "$key")" = "$before" ] || wrong 'it has another key'

step 'Renew it with one that does not start'
script broken 'renew=yes'
on 'bash /root/install' >"$work/said" 2>&1 && wrong 'says that it worked'
grep --quiet 'The one from before runs again' "$work/said" || wrong "$(tail -5 "$work/said")"
on 'cmp /root/good /usr/local/bin/let-there-be-agent' || wrong 'the broken one stayed'
answers || wrong 'the one from before does not answer'
[ "$(on "$key")" = "$before" ] || wrong 'it has another key'

step 'All of it works.'

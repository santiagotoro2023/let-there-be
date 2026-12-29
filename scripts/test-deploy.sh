#!/usr/bin/env bash
# Tries deploy/ for real, on a fresh Debian 13 with systemd inside a container: install, back up,
# update, two updates that break, a restore on an empty machine. Needs Docker, and about five minutes.
#
#   scripts/test-deploy.sh [image]    without one it builds the image first
set -euo pipefail
cd "$(dirname "$0")/.."

box=let-there-be-deploy-test
work=$(mktemp --directory)
trap 'docker rm --force --volumes "$box" >/dev/null 2>&1; rm --recursive --force "$work"' EXIT

step() { printf '\n== %s\n' "$*"; }
wrong() {
  echo "WRONG: $*" >&2
  docker exec "$box" sh -c 'docker logs --tail 30 let-there-be; journalctl --no-pager -u let-there-be-update | tail -30' >&2 || true
  exit 1
}
on() { docker exec "$box" bash -c "$1"; }
is() { [ "$1" = "$2" ] || wrong "expected \"$2\", got \"$1\""; }

image=${1:-let-there-be:test}
if [ $# -eq 0 ]; then
  step 'Building the image'
  docker build --quiet --file deploy/Dockerfile --tag "$image" .
fi

step 'Three versions that do not exist: a good one, one that falls over, one that ruins the database first'
variant() { # name, version. Its folder in $work holds what it puts over the real files.
  mkdir --parents "$work/$1"
  docker build --quiet --tag "let-there-be:$1" --file - "$work/$1" <<TEXT >/dev/null
FROM $image
USER 0
RUN sed -i 's/"version": "[^"]*"/"version": "$2"/' package.json && cp apps/server/src/main.ts apps/server/src/real.ts
COPY . apps/server/src/
USER 10001:10001
TEXT
}
mkdir "$work/broken" "$work/ruins"
echo 'process.exit(1)' >"$work/broken/main.ts"
# It empties the accounts and leaves the mark of a newer version, which the one before refuses.
cat >"$work/ruins/main.ts" <<'TEXT'
import Database from 'better-sqlite3'

if (process.argv.length > 2) await import('./real.ts')
else {
  const db = new Database('/data/let-there-be.db')
  db.exec(`delete from users;
    insert into __drizzle_migrations (hash, created_at) values ('x', 99999999999999)`)
  process.exit(1)
}
TEXT
variant good 9.0.0
variant broken 9.0.1
variant ruins 9.0.2

step 'A fresh Debian 13'
docker build --quiet --tag "$box" - <<'TEXT' >/dev/null
FROM debian:trixie
RUN apt-get update && apt-get install --yes --no-install-recommends \
  ca-certificates docker-cli docker.io iproute2 systemd systemd-sysv
CMD ["/sbin/init"]
TEXT
docker run --detach --name "$box" --privileged --cgroupns private --tmpfs /run --tmpfs /tmp \
  --volume /var/lib/docker "$box" >/dev/null
# Asked from outside, and not at once: a process of ours in there while systemd begins would keep it
# from sharing out memory and processes. It ends up "degraded", because a container cannot load
# kernel modules. What counts is that it is done.
for _ in $(seq 60); do
  sleep 1
  state=$(on 'systemctl is-system-running' 2>/dev/null) || true
  [[ $state =~ ^(running|degraded)$ ]] && break
done
on 'docker info' >/dev/null 2>&1 || wrong 'Docker does not start in there'
docker save "$image" let-there-be:good let-there-be:broken let-there-be:ruins | docker exec --interactive "$box" docker load >/dev/null
docker cp --quiet deploy/install.sh "$box:/root/install.sh"

here=/srv/let-there-be
version() { on 'docker exec let-there-be node -p "require(\"/app/package.json\").version"'; }
healthy() {
  on 'curl --silent --insecure --fail --retry 20 --retry-delay 1 --retry-all-errors https://127.0.0.1:8443/healthz && echo yes'
}
people() {
  on "docker exec let-there-be node -e \"
    const db = new (require('/app/apps/server/node_modules/better-sqlite3'))('/data/let-there-be.db')
    console.log(db.prepare('select count(*) as n from users').get().n)\""
}
status() { on "sed 's/.*\"state\":\"\([a-z]*\)\",\"version\":\"\([^\"]*\)\",\"problem\":\"\([a-z]*\)\".*/\1 \2 \3/' $here/updates/status.json"; }

step 'Install'
on "/root/install.sh --image $image" | tee "$work/said"
grep --quiet 'setup code: [A-Z0-9]\{8\}' "$work/said" || wrong 'no setup code'
is "$(healthy)" yes
now=$(version)
is "$(on "stat --format '%a %u' $here/master.key $here/data $here/backup | tr '\n' ' '")" '600 10001 700 10001 700 10001 '

step 'The container writes into its three folders and nowhere else'
in_app() { on "docker exec let-there-be sh -c '$1'" 2>/dev/null; }
in_app 'touch /data/x /backup/x /request/x && rm /data/x /backup/x /request/x' || wrong 'cannot write its own folders'
for place in /app /updates /run/secrets/master.key; do
  in_app "touch $place/x || echo x >> $place" && wrong "can write $place"
done
is "$(in_app 'grep CapEff /proc/1/status | cut -f 2')" 0000000000000000

step 'Install again: nothing is lost'
key=$(on "sha256sum $here/master.key")
on "/root/install.sh --image $image" >/dev/null
is "$(on "sha256sum $here/master.key")" "$key"

step 'Somebody has an account'
code=$(on 'docker logs let-there-be 2>&1' | grep --only-matching 'setup code: [A-Z0-9]*' | tail -1 | cut --delimiter ' ' --fields 3)
on "origin=\$(sed -n 's/^LET_THERE_BE_ORIGIN=//p' $here/settings.env)
  ask() { curl --silent --insecure --fail --cookie /tmp/c --cookie-jar /tmp/c -H \"origin: \$origin\" \
    -H 'x-requested-with: let-there-be' -H 'content-type: application/json' --data \"\$2\" \"\$origin/api\$1\"; }
  ask /setup/code '{\"code\":\"$code\"}' && ask /setup/owner '{\"name\":\"Zoe\",\"password\":\"violet-lamp-on-the-roof\",\"language\":\"en\"}'" >/dev/null ||
  wrong 'no account'
is "$(people)" 1

step 'A release that nobody has signed, and an older one'
on 'let-there-be update 0.0.0' && wrong 'took an old version'
is "$(status)" 'failed 0.0.0 version'
on 'let-there-be update "1.0.0; id"' && wrong 'took something that is no version'

step 'An update that works'
on 'let-there-be update --image let-there-be:good'
is "$(version)" 9.0.0
is "$(status)" 'done 9.0.0 '
is "$(people)" 1

step 'An update that does not start goes back by itself'
on 'let-there-be update --image let-there-be:broken' && wrong 'says that it worked'
is "$(version)" 9.0.0
is "$(healthy)" yes
is "$(status)" 'failed 9.0.1 start'
is "$(people)" 1

step 'An update that ruins the database goes back to the backup'
on 'let-there-be update --image let-there-be:ruins' && wrong 'says that it worked'
is "$(version)" 9.0.0
is "$(healthy)" yes
is "$(status)" 'failed 9.0.2 start'
is "$(people)" 1

step 'What the app asks for: only a version, and only a newer one'
on "ln -s /etc/shadow $here/request/version; sleep 5; [ ! -L $here/request/version ]" || wrong 'the link is still there'
is "$(status)" 'failed  version'
on "echo 1.0.0 > $here/request/version; sleep 8; [ ! -e $here/request/version ]" || wrong 'nobody took it'
is "$(status)" 'failed 1.0.0 version'
is "$(version)" 9.0.0

step 'A new master key, and a way back in'
on 'let-there-be new-key' >"$work/said" || wrong "$(<"$work/said")"
is "$(on "docker inspect --format '{{range .Mounts}}{{if eq .Destination \"/run/secrets/master.key\"}}{{.RW}}{{end}}{{end}}' let-there-be")" false
[ "$(on "sha256sum $here/master.key")" != "$key" ] || wrong 'the same key'
is "$(healthy)" yes
[[ $(on 'let-there-be reset-access zoe') == *https://* ]] || wrong 'no link'

step 'A restore on an empty machine, with only the backup and the key'
id=$(on 'let-there-be backup' | tail -1)
on "let-there-be stop && rm --recursive $here/data/* && let-there-be restore $id"
is "$(healthy)" yes
is "$(people)" 1

step "All of it works. It began with version $now."

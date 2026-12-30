#!/usr/bin/env bash
# Takes everything off the host of the test lab that Let There Be has made there: machines in its pool
# with their backups, images, the names of graphics cards, pool, roles, user and keys. After that the
# host is as bare as somebody's first one. On any host with another name it refuses.
#
#   scripts/testlab/wipe-host.sh [--yes]
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/testlab/lab.sh

[ "$(in_lab hostname)" = "$name" ] || fail "This is not $name. Nothing was touched."

# shellcheck disable=SC2016 # all of it runs over there
script='
set -euo pipefail
deed=$1
list() { pvesh get "$1" --output-format json 2>/dev/null | perl -MJSON -0777 -ne "for (@{ decode_json(\$_) }) { $2 }"; }
begun() { echo "  $*"; [ "$deed" = show ] || "$@" >/dev/null; }
while read -r type id; do
  [ -n "$type" ] || continue
  tool=$([ "$type" = qemu ] && echo qm || echo pct)
  [ "$deed" = show ] || { $tool stop "$id" >/dev/null 2>&1 || true; $tool unlock "$id" 2>/dev/null || true; }
  while read -r volume; do
    [ -z "$volume" ] || begun pvesm free "$volume"
  done < <(pvesm list local --content backup --vmid "$id" 2>/dev/null | awk "NR > 1 { print \$1 }")
  begun "$tool" destroy "$id" --purge
done < <(pvesh get /pools/let-there-be --output-format json 2>/dev/null |
  perl -MJSON -0777 -ne "for (@{ decode_json(\$_)->{members} }) { print qq(\$_->{type} \$_->{vmid}\n) if \$_->{vmid} }")
while read -r card; do
  [ -z "$card" ] || begun pvesh delete "/cluster/mapping/pci/$card"
done < <(list /cluster/mapping/pci "print qq(\$_->{id}\n) if \$_->{id} =~ /^let-there-be-/")
while read -r user; do
  [ -z "$user" ] || begun pveum user delete "$user"
done < <(list /access/users "print qq(\$_->{userid}\n) if \$_->{userid} eq q(let-there-be@pve)")
while read -r pool; do
  [ -z "$pool" ] || begun pveum pool delete "$pool"
done < <(list /pools "print qq(\$_->{poolid}\n) if \$_->{poolid} eq q(let-there-be)")
while read -r role; do
  [ -z "$role" ] || begun pveum role delete "$role"
done < <(list /access/roles "print qq(\$_->{roleid}\n) if \$_->{roleid} =~ /^let-there-be-/")
for file in /var/lib/vz/import/debian-13-genericcloud-amd64.qcow2; do
  [ ! -e "$file" ] || begun rm "$file"
done
'
say "On $name this goes:"
in_lab bash -s show <<<"$script"
if [ "${1:-}" != --yes ]; then
  read -r -p 'Go on? [y/N] ' answer
  [[ $answer == [yYjJ]* ]] || fail 'Nothing was changed.'
fi
say 'Removing it:'
in_lab bash -s go <<<"$script"

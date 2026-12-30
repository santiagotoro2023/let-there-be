#!/usr/bin/env bash
# Gives Let There Be access to this Proxmox VE (docs/services/proxmox.md, "Rights"). Nobody types a
# password: the script makes a user of its own with a key, and hands that key over.
#
# The line for the shell comes from Let There Be, which puts these before the script:
#   report_to   where to hand it over, with a code that works once
#   name        of the key: one for each Let There Be that uses this host
#   pin         the public key of the certificate there, if no known authority vouches for it
#   scope       own: change only what Let There Be has made. whole: everything on this host
set -euo pipefail

: "${report_to:?This script needs the line that Let There Be shows. Open it there: Add app, Proxmox VE.}"
pin=${pin:-}
scope=${scope:-own}
name=${name:-$(printf %s "$report_to" | sha256sum | cut -c1-8)}

user=let-there-be@pve
pool=let-there-be

fail() {
  echo
  echo "$*" >&2
  exit 1
}
[ "$(id -u)" = 0 ] || fail "Please run this as root, in the shell of the Proxmox host."
command -v pveum >/dev/null || fail "This is not a Proxmox VE host."
version=$(pveversion | sed -E 's|^pve-manager/([0-9.]+).*|\1|')
[ "${version%%.*}" -ge 8 ] || fail "Let There Be needs Proxmox VE 8 or newer. This is $version."

if [ "$scope" = whole ]; then
  may="  - It may do everything on this host, as you can: machines, storage, network, updates."
else
  may="  - It sees everything on this host, and changes only machines in its own pool, \"$pool\"."
fi
cat <<EOF

Let There Be wants to connect to this Proxmox VE $version ("$(hostname)").

  - A user "$user" and a key for it are made here.
$may
  - Your machines, their data and your password are not touched.

To take it back later: pveum user delete $user

EOF
answer=
read -r -p "Go on? [y/N] " answer </dev/tty || true
case $answer in
  [yYjJ]*) ;;
  *) fail "Nothing was changed." ;;
esac

# What this version does not know would be refused, so it is left out.
has() { [[ $1 == *"$2"* ]]; }
roles=$(pveum role list --output-format json)
known=$(perl -MJSON -0777 -ne 'print join "\n", map { split /,/, $_->{privs} } @{ decode_json($_) }' \
  <<<"$roles" | sort -u)
role() {
  local role=$1 privileges=()
  shift
  for one in "$@"; do
    if grep -qx "$one" <<<"$known"; then privileges+=("$one"); fi
  done
  local list
  list=$(IFS=,; echo "${privileges[*]}")
  if has "$roles" "\"roleid\":\"$role\""; then
    pveum role modify "$role" --privs "$list"
  else
    pveum role add "$role" --privs "$list"
  fi
}
# Both the user and its key need a right, otherwise it does not count.
allow() {
  pveum acl modify "$1" --roles "$2" --users "$user"
  pveum acl modify "$1" --roles "$2" --tokens "$user!$token"
}

echo
echo "Making the user and its key"
has "$(pveum user list --output-format json)" "\"userid\":\"$user\"" ||
  pveum user add "$user" --comment "Let There Be"
token=$name
pveum user token delete "$user" "$token" >/dev/null 2>&1 || true
secret=$(pveum user token add "$user" "$token" --privsep 1 --comment "Let There Be" --output-format json |
  perl -MJSON -0777 -ne 'print decode_json($_)->{value}')

has "$(pveum pool list --output-format json)" "\"poolid\":\"$pool\"" ||
  pveum pool add "$pool" --comment "Made by Let There Be"
if [ "$scope" = whole ]; then
  allow / Administrator
  # A rule for a place counts instead of the one for everything above it, and the user may still have
  # such rules from a key with fewer rights.
  for place in "/pool/$pool" /storage /nodes /sdn /mapping; do
    pveum acl modify "$place" --roles Administrator --users "$user"
  done
else
  role let-there-be-view VM.Audit VM.GuestAgent.Audit Sys.Audit Sys.Syslog Datastore.Audit SDN.Audit \
    Mapping.Audit Pool.Audit
  role let-there-be-manage VM.Allocate VM.Audit VM.Clone VM.Config.Disk VM.Config.CDROM VM.Config.CPU \
    VM.Config.Memory VM.Config.Network VM.Config.HWType VM.Config.Options VM.Config.Cloudinit \
    VM.PowerMgmt VM.Snapshot VM.Snapshot.Rollback VM.Backup VM.Migrate VM.Replicate VM.Console \
    VM.GuestAgent.Audit VM.GuestAgent.FileSystemMgmt VM.Monitor Pool.Audit Pool.Allocate
  role let-there-be-store Datastore.Audit Datastore.AllocateSpace Datastore.AllocateTemplate
  role let-there-be-use SDN.Audit SDN.Use Mapping.Audit Mapping.Use Sys.Audit Sys.Syslog Sys.AccessNetwork
  allow / let-there-be-view
  allow "/pool/$pool" let-there-be-manage
  allow /storage let-there-be-store
  allow /nodes let-there-be-use
  allow /sdn let-there-be-use
  allow /mapping let-there-be-use
fi
# Rights of an earlier key went with that key. What its user may do stays, unless another key needs it.
rights=$(pveum acl list --output-format json | perl -MJSON -0777 -ne '
  for (@{ decode_json($_) }) { print "$_->{type} $_->{ugid} $_->{path}\n" if $_->{roleid} eq "Administrator" }')
if ! grep -qF "token $user!" <<<"$rights"; then
  while read -r kind who place; do
    if [ "$kind $who" = "user $user" ]; then
      pveum acl delete "$place" --roles Administrator --users "$user"
    fi
  done <<<"$rights"
fi

# The image of a new machine's system needs a storage that takes it. Older hosts have none.
if ! [[ $(pvesh get /storage --output-format json) =~ [\",]import[\",] ]]; then
  content=$(pvesh get /storage/local --output-format json |
    perl -MJSON -0777 -ne 'print decode_json($_)->{content}') &&
    pvesm set local --content "$content,import" || true
fi

echo "Handing the key to Let There Be"
certificate=/etc/pve/local/pveproxy-ssl.pem
[ -f "$certificate" ] || certificate=/etc/pve/local/pve-ssl.pem
fingerprint=$(openssl x509 -in "$certificate" -noout -fingerprint -sha256 | cut -d= -f2)
report=$(
  TOKEN="$user!$token" SECRET=$secret FINGERPRINT=$fingerprint VERSION=$version NODE=$(hostname) \
    ADDRESSES=$(hostname -I) SCOPE=$scope perl -MJSON -e 'print encode_json({
      token => $ENV{TOKEN}, secret => $ENV{SECRET}, fingerprint => $ENV{FINGERPRINT},
      version => $ENV{VERSION}, node => $ENV{NODE}, scope => $ENV{SCOPE},
      addresses => [split / /, $ENV{ADDRESSES}],
    })'
)
origin=$(sed -E 's|^(https?://[^/]+).*|\1|' <<<"$report_to")
secure=()
[ -z "$pin" ] || secure=(--insecure --pinnedpubkey "$pin")
# On standard input, so that no list of programs shows the key.
if ! reply=$(curl --silent --show-error --fail-with-body --max-time 60 "${secure[@]}" \
  -H 'content-type: application/json' -H 'x-requested-with: let-there-be' -H "origin: $origin" \
  --data-binary @- "$report_to" <<<"$report"); then
  pveum user token delete "$user" "$token" >/dev/null 2>&1 || true
  fail "Let There Be did not take it: ${reply:-no answer}. The key was deleted again. Make a new line there and try once more."
fi
echo
echo "Done. Go back to Let There Be, it goes on by itself."

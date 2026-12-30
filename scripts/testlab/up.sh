#!/usr/bin/env bash
# A real Proxmox VE to test against, in a VM on this machine (docs/TESTLAB.md). The first time it
# installs it from the official ISO, which takes about ten minutes. After that it starts in one.
#
#   scripts/testlab/up.sh      start it, and install it if it is not there
#   scripts/testlab/reset.sh   back to how it was right after the installation
#   scripts/testlab/down.sh    stop it; with --delete also remove it
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/testlab/lab.sh

[ -e /dev/kvm ] || fail "This machine cannot run VMs: there is no /dev/kvm."
mkdir -p "$lab"
docker build -q -t "$image" scripts/testlab >/dev/null
docker network inspect "$network" >/dev/null 2>&1 ||
  docker network create --subnet "$range.0/24" --gateway "$range.1" "$network" >/dev/null

spare_disks
if [ ! -f "$lab/base.qcow2" ]; then
  iso="$lab/$iso_name"
  if ! echo "$iso_sum  $iso" | sha256sum -c --status 2>/dev/null; then
    say "Downloading $iso_name"
    curl -fL --no-progress-meter -o "$iso" "https://enterprise.proxmox.com/iso/$iso_name"
    echo "$iso_sum  $iso" | sha256sum -c --status || fail "The download does not match its checksum."
  fi
  [ -f "$lab/key" ] || ssh-keygen -q -t ed25519 -N '' -C let-there-be-testlab -f "$lab/key"
  # Nobody needs the password: the key opens it. So it is random, and written down nowhere.
  password=$(openssl rand -base64 30 | openssl passwd -6 -stdin)
  cat >"$lab/answer.toml" <<EOF
[global]
keyboard = "de-ch"
country = "ch"
fqdn = "$name.testlab.invalid"
mailto = "root@testlab.invalid"
timezone = "Europe/Zurich"
root-password-hashed = "$password"
root-ssh-keys = ["$(cat "$lab/key.pub")"]
reboot-mode = "power-off"

[network]
source = "from-answer"
cidr = "$address/24"
dns = "$dns"
gateway = "$range.1"
filter.ID_NET_NAME_MAC = "*5254007e5701"

[disk-setup]
filesystem = "ext4"
disk-list = ["sda"]
EOF
  say "Preparing the installer"
  docker run --rm -v "$lab:/lab" --entrypoint proxmox-auto-install-assistant "$image" \
    prepare-iso "/lab/$iso_name" --fetch-from iso --answer-file /lab/answer.toml \
    --output /lab/installer.iso --tmp /lab >/dev/null
  docker run --rm -v "$lab:/lab" --entrypoint qemu-img "$image" \
    create -q -f qcow2 /lab/installing.qcow2 "${DISK_SIZE:-100G}"
  say "Installing Proxmox VE. This takes a while."
  machine --rm -e DISK=installing.qcow2 "$image" install >/dev/null
  mine mv /lab/installing.qcow2 /lab/base.qcow2
  mine rm /lab/installer.iso /lab/answer.toml
fi
[ -f "$lab/disk.qcow2" ] || fresh_disk
if [ -z "$(docker ps -q -f "name=^$container\$")" ]; then
  docker rm -f "$container" >/dev/null 2>&1 || true
  say "Starting it"
  machine -d -e DISK=disk.qcow2 "$image" >/dev/null
fi
for _ in $(seq 90); do
  if curl -sk -m 3 -o /dev/null "https://$address:8006/"; then
    say "Proxmox VE answers at https://$address:8006. A shell: scripts/testlab/shell.sh"
    exit 0
  fi
  sleep 2
done
fail "It did not answer within three minutes. See $lab/console.log."

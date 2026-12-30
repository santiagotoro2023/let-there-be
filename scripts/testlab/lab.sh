# shellcheck shell=bash disable=SC2034 # what the scripts of the test lab share
lab="$PWD/.testlab"
image=let-there-be-testlab
container=let-there-be-testlab
network=let-there-be-testlab
range=172.30.77
address=$range.10
dns=${LAB_DNS:-9.9.9.9}
# The host's name. wipe-host.sh and the tests refuse to touch one that is called differently.
name=let-there-be-test
iso_name=proxmox-ve_9.3-1.iso
iso_sum=cc4fc97b9ac3a5712ad5b665195753571923a18e11f5c2ebb113fdc29a50bd36

say() { echo "$*"; }
fail() {
  echo "$*" >&2
  exit 1
}
machine() {
  docker run --name "$container" --network "$network" --cap-add NET_ADMIN \
    --device /dev/kvm --device /dev/net/tun -v "$lab:/lab" \
    -e CORES="${LAB_CORES:-4}" -e MEMORY="${LAB_MEMORY:-8G}" "$@"
}
# The files belong to the container's user.
mine() { docker run --rm -v "$lab:/lab" --entrypoint "$1" "$image" "${@:2}"; }
# Everything that happens goes into this one, so that the installation stays as it was.
fresh_disk() {
  mine rm -f /lab/disk.qcow2
  mine qemu-img create -q -f qcow2 -b base.qcow2 -F qcow2 /lab/disk.qcow2
  mine rm -f /lab/spare1.qcow2 /lab/spare2.qcow2
}
# They take no space until something is written to them.
spare_disks() {
  local one
  for one in spare1 spare2; do
    [ -f "$lab/$one.qcow2" ] || mine qemu-img create -q -f qcow2 "/lab/$one.qcow2" 8G
  done
}
in_lab() {
  ssh -i "$lab/key" -o UserKnownHostsFile="$lab/known_hosts" -o StrictHostKeyChecking=accept-new \
    -o LogLevel=ERROR "root@$address" "$@"
}
stop_lab() {
  in_lab poweroff >/dev/null 2>&1 || true
  timeout 90 docker wait "$container" >/dev/null 2>&1 || true
  docker rm -f "$container" >/dev/null 2>&1 || true
}

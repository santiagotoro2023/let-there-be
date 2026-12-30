#!/usr/bin/env bash
# Runs inside the container of the test lab: one VM, whose network card is in the container's network.
# So the VM, and the VMs inside it, have addresses there and can be reached from this machine.
set -euo pipefail
cd /lab

ip link add br0 type bridge
ip link set br0 up
ip addr flush dev eth0
ip link set eth0 master br0
ip tuntap add tap0 mode tap
ip link set tap0 master br0 up

# shellcheck disable=SC2054 # QEMU wants the commas
machine=(
  qemu-system-x86_64 -enable-kvm -cpu host -smp "${CORES}" -m "${MEMORY}" -machine q35
  -nographic -serial file:/lab/console.log -monitor unix:/lab/monitor.sock,server,nowait
  -netdev tap,id=net0,ifname=tap0,script=no,downscript=no
  -device "virtio-net-pci,netdev=net0,mac=52:54:00:7e:57:01"
  -device virtio-scsi-pci -drive "file=/lab/${DISK},if=none,id=system,discard=unmap"
  -device scsi-hd,drive=system,bootindex=1
)
if [ "${1:-}" = install ]; then
  exec "${machine[@]}" -cdrom /lab/installer.iso -boot once=d
fi
exec "${machine[@]}"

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
  qemu-system-x86_64 -enable-kvm -cpu host -smp "${CORES}" -m "${MEMORY}"
  # What a real host needs to hand a card to one of its VMs. It has to come before the cards.
  -machine q35,kernel-irqchip=split -device intel-iommu,intremap=on,caching-mode=on
  -nographic -serial file:/lab/console.log -monitor unix:/lab/monitor.sock,server,nowait
  -netdev tap,id=net0,ifname=tap0,script=no,downscript=no
  -device "virtio-net-pci,netdev=net0,mac=52:54:00:7e:57:01"
  -device virtio-scsi-pci -drive "file=/lab/${DISK},if=none,id=system,discard=unmap"
  -device scsi-hd,drive=system,bootindex=1
  # A second graphics card, in a slot of its own, to give to a VM. It computes nothing.
  -device pcie-root-port,id=slot1,chassis=1,slot=1 -device bochs-display,bus=slot1
  # Two empty disks to make storage of, and something in a USB socket.
  -drive "file=/lab/spare1.qcow2,if=none,id=spare1,discard=unmap"
  -device scsi-hd,drive=spare1,serial=spare1
  -drive "file=/lab/spare2.qcow2,if=none,id=spare2,discard=unmap"
  -device scsi-hd,drive=spare2,serial=spare2
  -device qemu-xhci -device usb-tablet
)
if [ "${1:-}" = install ]; then
  exec "${machine[@]}" -cdrom /lab/installer.iso -boot once=d
fi
exec "${machine[@]}"

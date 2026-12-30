# A lab to test in

The owner has no homelab yet, but a test machine with a completely fresh Proxmox VE (D51). Everything on that machine may be created, broken and wiped. **Nothing else in the network may be touched.**

**First thing after connecting:** read CPU, memory, disks, storages, GPU and network from the host, write them into `docs/STATUS.md`, and plan the tests to fit. Its size is unknown (O2).

## What works where

| Work | Needs |
|---|---|
| Design, foundation, connectors, pages | Only the build machine. Fakes and the real apps in Docker |
| Agent, NGINX, certificates (staging), VPN servers, recipes | Docker on the build machine, plus throwaway Debian systems in containers with systemd or in VMs |
| Creating VMs, consoles, backup of VMs, first start on Proxmox | The Proxmox test machine. Until it is connected: Proxmox inside a VM |

`scripts/preflight.sh` says whether this machine can run VMs (`/dev/kvm`).

## Starting over

The first start from a bare Proxmox is the most important thing to test, and it can only be tried on a host without traces. `scripts/testlab/wipe-host.sh`, removes everything Let There Be made on the test host: its machines with their backups, the image, the names of graphics cards, pool, roles, user and keys. It lists what it will delete, and refuses on any host that is not called `let-there-be-test`. If the host itself has to be reinstalled, ask the owner.

## Proxmox inside a VM

Useful for automatic tests and before the test machine is connected. If `/dev/kvm` exists: `scripts/testlab/up.sh`, installs Proxmox VE from its official ISO with an answer file (Proxmox's automated installation), 4 cores, 8 GB, 100 GB, two empty disks, a second graphics card and something on USB, inside a Docker container with a network of its own (`172.30.77.0/24`, the host at `.10`). Then `pnpm test:real proxmox` runs our side against it, `pnpm test:real places` makes a machine with WireGuard there and connects a device, and `pnpm test:real lists` everything under Administration. The second one needs a key that may do everything, in `.testlab/whole.token` as `user@realm!name=secret`: make it on the lab with `pveum user add tests-whole@pve`, `pveum acl modify / --users tests-whole@pve --roles Administrator` and `pveum user token add tests-whole@pve tests --privsep 0`. `scripts/testlab/shares.sh` puts shares and disks for the network on the lab, for the tests that search for them; run it again after a restart of the lab. With the same key `node scripts/testlab/record.mjs` records what the fake answers with. Nothing heavy may run beside it: on 4 cores, waits get too long and tests fail that are right. `down.sh` removes it, `reset.sh` returns to a clean snapshot. VMs inside VMs are slow but real. If the build machine is itself a VM on Proxmox, its CPU type must be `host` and nested virtualisation switched on in the host; say this to the owner with the two commands.

If it does not exist and the test machine is not connected: go on with fakes and Docker hosts, build everything that can be built, and write on top of `docs/STATUS.md` which checks are still open because of it. **Do not call anything "working on Proxmox" that only ran against a fake.**

## Real apps instead of fakes

Because everything is new, there is no data to protect and every app can be installed from its recipe on the build machine. So connectors are developed against the real app, filled by a script with test data (`fakes/<id>/seed.ts`): enough to look real, a few thousand entries, long names, umlauts, broken files. The fakes stay for fast tests and for errors that a real app does not produce on request.

Sample documents, photos and films: public domain only, sources in `docs/THIRD-PARTY.md`.

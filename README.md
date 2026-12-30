# Let There Be

One place to install, run and use everything you host yourself. It makes the machines on your Proxmox host, sets the apps up in them, connects them, and shows all of them in one interface.

**Status: early.** Version 0.1 looks after Proxmox VE, Ollama, WireGuard and NGINX. Other apps can be added as links so far. What comes next is in [docs/PHASES.md](docs/PHASES.md).

## Install

You need a host with Proxmox VE 8 or newer on an Intel or AMD processor, with 1 GB of memory and about 10 GB of disk to spare. Open its shell (in Proxmox: your host, then "Shell") and run this as root:

```sh
bash -c "$(curl -fsSL https://github.com/santiagotoro2023/let-there-be/releases/latest/download/install-on-proxmox.sh)"
```

It asks for a name, a storage and a fixed address, says what it will do, and starts after your yes. A few minutes later it prints the address to open and a setup code. The browser takes you through the rest.

No Proxmox, other options, updating, backups, removing it: [docs/SETUP.md](docs/SETUP.md).

## What it does today

- **Proxmox VE:** machines, consoles, storage, networks, firewall, backups, users and the rest of its administration.
- **Ollama:** a machine of its own with one click, also with a graphics card. Models, chats and every setting of the server.
- **WireGuard:** a VPN for your home. Devices connect with a QR code.
- **NGINX:** names for your apps, certificates that renew themselves, ports that lead on to another machine (a remote desktop, a game), and every configuration file. A change that breaks something goes back by itself.
- **A helper** that uses your own Ollama. It answers questions about your apps and proposes what could be done. Nothing happens without your click.
- Accounts, roles and rights for other people, activity, alerts, English and German.

## Updates

When a new version is there, Let There Be tells you. "Update" under Settings, "Update Let There Be", does the rest: a backup, the new version, changes to the database. If the new version does not start, the old one comes back with all its data.

## Your data stays with you

No account, no tracking. Once a day it asks github.com for a newer version, and you can turn that off. Without Let There Be, everything goes on as plain Proxmox, plain NGINX and plain WireGuard.

## Security

The images are built by GitHub from this repository and signed. The installer and every update check that.

## Licence

MIT. Material by others: [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md). The names and logos of the apps belong to their projects. None of them is a partner of this one.

# What is new

## 0.2.2

- **Installing, corrected:** the lines that the installer shows at the end, for the master key and for getting back in, work at once. Before, they said "QEMU guest agent is not running" until the machine was started again. If you have installed 0.1.0 or 0.2.1, restart its machine once in Proxmox.

## 0.2.1

- **Agents follow by themselves:** after an update of Let There Be, the small programs on the machines of WireGuard, NGINX and Ollama are renewed too, one after the other. If a new one does not start, the one from before comes back. For an agent that you installed by hand, an alert says so and shows the line to run.
- The settings of these apps show the version of their agent.
- **WireGuard, corrected:** adding, changing or removing a device could, now and then, cut off another one that was just in use.

There was no version 0.2.0: its last test found that mistake.

## 0.1.0

The first version that can be installed. It is early: try it on a host where nothing is lost.

- **Installing:** one line in the shell of a Proxmox host makes a machine with Let There Be and connects the two (`docs/SETUP.md`).
- **Updating:** with a click, after a backup, and back by itself if the new version does not start.
- **Proxmox VE:** machines, consoles, storage, networks, firewall, backups, users and the rest of its administration.
- **Ollama:** set up on a machine of its own, also with a graphics card. Models, chats and every setting of the server.
- **WireGuard:** set up on a machine of its own. Devices connect with a QR code.
- **NGINX:** set up on a machine of its own. Sites, files, logs and history, and certificates over the DNS or port 80 that renew themselves.
- **The helper:** uses your own Ollama, answers questions about your apps and proposes what could be done.

Not there yet: installing other apps, OpenVPN, and renewing the small program on the machines of WireGuard, NGINX and Ollama with an update.

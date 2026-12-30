# What is new

## 0.3.1

- **Your own names:** the installer and the guides for Ollama, WireGuard and NGINX ask what the machine should be called. That is also its hostname.
- **Ports in NGINX:** what comes in at a port can go on to another machine at home, over TCP or UDP, for example to a remote desktop. For everybody or only for certain networks. An NGINX from the packages of Debian or Ubuntu needs `libnginx-mod-stream` for that; one that Let There Be has set up needs nothing.
- **The installer** asks on which storage the disk should be, if there are several, and is easier to read: questions, a summary, and each step with the time it took.
- **Half the memory:** the machine of Let There Be gets 1 GB instead of 2. It uses about 450 MB. An installation that you have already can be made smaller in Proxmox: its machine, "Hardware", "Memory", 1024, then restart it.
- **More models for Ollama:** sixteen that we have chosen, by what they need, with what speaks for and against each. Among them bonsai-2:4b: in our test without a graphics card it wrote 1.7 times as fast as qwen3.5:4b, which it is built like.
- **A quicker helper:** "Think first" now stands beside the model and is off when you choose one. If you have chosen yours already, switch it off yourself: without a graphics card that makes minutes into seconds.
- **"Try it"** has a stop button. It also stops by itself when you leave the page.
- **Corrected:** the field for changing a message that you have sent no longer runs out of the panel.

There was no version 0.3.0: a last check stopped it before it was published.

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

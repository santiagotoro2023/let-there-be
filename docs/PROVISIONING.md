# Installing and running things

The owner has no homelab yet. This app builds it: "one can add Proxmox hosts and it spins up and manages containers and data and VMs all on its own". This file says how. The recipe format is in `docs/RECIPES.md`.

The Proxmox calls named here exist in Proxmox's API schema of December 2026. The whole chain has **not** been tried on a real host yet. Trying it is the first task of phase 3.

## 1. The picture

```
this app (own small VM)
  |-- Proxmox API ------> creates, changes, backs up VMs
  |-- let-there-be-agent (in each app VM, on NGINX, on the VPN)
        |-- Docker: the apps
        |-- data folders, dumps
```

- **Host:** a machine with Proxmox VE. Or, without Proxmox, any Debian 13 machine with Docker: "Docker host".
- **App VM:** a Debian 13 VM this app made, with Docker and the agent. Apps run in it as containers.
- **App:** one recipe, installed once. Never by hand-written commands.

**Why Docker inside VMs and not LXC:** the apps publish Docker images, a VM isolates them well, one VM can be backed up and restored as a whole. Proxmox can run these images directly as LXC containers, but that is still a technology preview. Look at it again after `v1.0.0`. Existing LXC containers are still managed like VMs.

## 2. The first start

Someone starts with a machine that has only Proxmox VE on it. The goal: **from there to the first running app in under 15 minutes, with one command and no terminal after that.**

1. The README gives one line for the Proxmox shell. It runs `deploy/install-on-proxmox.sh`, which asks for a name, a storage, a bridge and an address (D81), explains what it will do, asks yes or no, then:
   - downloads the Debian 13 cloud image and checks its SHA-512,
   - makes this app's VM (2 cores, 1 GB, 40 GB that are only taken when used; more can be given, D71. Measured on 30.12.2026: 440 MB in use at rest, and with 1 GB never less than 178 MB free while the image was unpacked anew and a backup and a look for packages ran), and reads its address and its SSH host key from its serial console, so that nobody in the network can pretend to be it,
   - installs Docker and the app in it over SSH, with a key that is gone at the end,
   - makes the user, the roles and the API token with `add-proxmox-host.sh` from that same image, and hands the token over with `let-there-be add-host`, so nobody copies it. That works before there is an account,
   - prints the address and the setup code. From then on the way in for the owner of the host is `qm guest exec`.
   If something goes wrong, the half-made VM is deleted again.
2. Without Proxmox: `deploy/install.sh` on any Debian 13 machine does the same without the VM, and that machine becomes the first Docker host.
3. The wizard (`docs/FIRST-RUN.md`). What it sets up in the lab, and what can also be done later under Settings, "Lab":
   - **Storage:** which disks hold systems, which hold data, where backups go. The app reads the storages from Proxmox and proposes. If backups would lie on the same disk as the data, it says so and keeps a notice on Home.
   - **Network:** range, gateway and DNS server, read from the host. A free block of fixed addresses for app VMs, checked by looking for used ones.
   - **Domain:** the domain and access to its DNS. Without a domain: apps are reached by address and port over HTTPS with this app's own certificate authority, and the app explains what will be missing (passkeys, browser trust without a manual step).
   - **Gateway:** installs plain NGINX with the agent in a small VM and connects certificates. After that every app gets a real name and HTTPS by itself.
   - **Internal DNS:** either "my router can do it" with the exact entries to copy, or "install one", which installs AdGuard Home from the catalogue and keeps the entries up to date.
   - **Backup:** schedule and target.
   - **Access from outside:** none, or VPN (installs WireGuard and shows a QR code). Opening to the internet is not offered here.

## 3. Installing an app

What the person sees:

1. Catalogue, app page: what it does, a real screenshot of **our** pages for it, what it needs (memory, disk, GPU), what this app can do with it, link to the project. One button: "Install". Second: "I already have it", which leads to the connect sheet.
2. One sheet with everything filled in: name, address (`photos.example.ch`), the host it runs on if there are several (D70), where the data goes, who may use it. "Advanced" opens the rest: VM, memory, version, environment, ports, backup.
3. "Install" starts. The app appears in the sidebar at once with "Installing". A page shows the steps in plain words with times, and the log for those who want it. Closing the browser changes nothing.
4. At the end: "Photos is ready." with "Open". The person is already signed in or has their account, and the connector works. **No second password to invent, no first-run page of the app to click through,** unless the app offers no way around it. Then our page says exactly what to do and waits.

What happens, each step written so that it can be repeated and undone:

| Step | Does | Undo |
|---|---|---|
| Check | Memory, disk, address, name, version, conflicts | |
| Place | Chooses or creates the app VM (section 4) | Deletes the VM if it was made for this and is empty |
| Prepare | Folders, secrets, networks | Removes them |
| Pull | Images by digest | |
| Start | Database first, then the app, waits for the health check | Stops and removes containers |
| Set up | Creates the admin, turns off open registration, creates our API credential, sets language and time zone | |
| Publish | NGINX site, certificate, DNS name, through `docs/AGENT.md` | Removes them |
| Connect | Connection with credential, rights, widgets | Removes it |
| Protect | Adds it to the backup, makes a first backup and checks it | Removes it from the schedule |

The steps are a task in the database. After a crash or restart the server goes on where it stopped, or undoes. A failed installation leaves nothing behind except what the person chooses to keep, and says which step failed, why, and what to try.

## 4. Where an app runs

The app decides and says why in one sentence. The person can choose differently: the host in the sheet itself, the VM under "Advanced". Nothing is ever installed on the VM of Let There Be itself (D70).

With several hosts, it proposes the one with the most free memory that has room for the data. Then, on that host:

1. The recipe says `isolation: own-vm` (gateway, VPN, DNS, mail, home automation, anything that needs a GPU or USB device): own VM.
2. Otherwise it goes into an existing app VM of the same trust group (`internal`, `media`, `public`) with enough free memory and disk.
3. Otherwise a new app VM, as big as this app needs and no bigger (below), with a 32 GB system disk that only takes the space that is used, and its own data disk.

Apps reachable from the internet never share a VM with others. Memory is never promised twice: the host keeps 15% free, and an installation that does not fit says what to stop or add.

**Lean (D71).** The host's memory is the thing that runs out first, so:

- **Containers first.** Apps of a trust group share one VM, because each further VM costs a whole system. Only the reasons in point 1 and the internet make another one.
- **Sizes are measured, not guessed.** `pnpm recipe test` records what an app uses at rest and at work, and the recipe's `needs` comes from that. A VM gets the sum of its apps plus the system. A VPN or DNS VM is therefore much smaller than one for photos.
- **It grows with its apps and shrinks again.** Installing raises the VM's memory if needed, removing an app lowers it, and removing the last one offers to delete the VM. If that needs a restart, the sheet says so first.
- **What a VM does not use goes back to the host** (memory ballooning, disks that give back deleted space). Phase 3 tries both on the test machine and writes down what really comes back.
- **One database server is not shared to save memory:** each app keeps its own, so that one can be restored or removed alone. They are set small instead.
- **Every container has a limit** from its recipe, so that one app cannot starve the others.
- **It stays visible.** The page of a host shows per app what it uses and what it was given. If an app needs far less than it has for two weeks, the app proposes the smaller size. It never shrinks anything by itself.

**GPU:** read the devices from the host. Passing one through needs IOMMU, which is a setting in the BIOS of the host and on by default in kernels since 6.8. The app checks, and says what to switch on. It does not change the host's boot settings.

What the real host does (9.3.1, tried with a second card in the lab, `connectors/proxmox/cards.ts`):

- Only root gives a device away by its address. Everybody else needs a **mapping**, a name for the device, and making one needs `Mapping.Modify`, with which every device of the host could be taken, also its network card. So the script that connects the host makes the names, for graphics cards only, and our key may just use them (`Mapping.Use`). A card that came later gets its name when the line runs again.
- Two machines can have the same card in their settings, but the second one does not start. So we refuse that before.
- A card can only be given alone if nothing else is in its IOMMU group, apart from its own parts such as sound.
- `pcie=1` works only with the machine type `q35`. New machines get it from us. Others get the card without it, because changing the type can take the network away from the system inside.
- With a card in it, the memory of a machine cannot be written down. A snapshot with memory fails in the middle, and then every other snapshot fails too, until the machine is started again. So we refuse both that and putting it to sleep.
- The host does not say how much memory a card has. Ollama says it once it has the card.

For Ollama this is a promise (D74), not an extra:

- The install sheet shows the cards of the chosen host by name, with "None" as another choice. NVIDIA comes first, then AMD, and a free one of those is proposed. Any other can be chosen, but is not proposed: Ollama gets little from it, and it is often the one that the screen of the host hangs on. If the host is not ready for it, the sheet says what is missing, and Ollama can be installed without the card first.
- **Open:** the app page has the same choice later: give a card, take it away, or take another one. The VM restarts for it, so that is a question first (level 2).
- A card passed through belongs to one running VM. If another one has it, for example Jellyfin's, the choice says which, and nothing is taken away silently.
- **Open:** after that the card is checked where it counts: `size_vram` in `/api/ps` after loading a model. If Ollama does not use the card, the page says so instead of only being slow.
- **Open:** the suggested models follow the memory of the card. Until then the guide only says which ones are too large for a machine without a card.
- A card that is given later needs its driver. Only a machine that was made with a card has it today, so "later" also means installing the driver then.

## 5. Making a VM through the API

1. Once per host: `POST /nodes/{node}/storage/{storage}/download-url` with `content=import`, the image `debian-13-genericcloud-amd64.qcow2` from `cloud.debian.org` with its checksum. The storage must allow the content type "import". The file name must end in `.qcow2`, otherwise Proxmox reads it in the wrong format and the VM does not start. For a VM with a passed-through GPU use the image `generic`, because `genericcloud` has fewer drivers.
2. `GET /cluster/nextid`, then `POST /nodes/{node}/qemu`: `scsihw=virtio-scsi-single`, `scsi0=<storage>:0,import-from=<storage>:import/<file>,discard=on,ssd=1,iothread=1`, `machine=q35`, `scsi1=<storage>:cloudinit` (not `ide2`: the small image has no driver for the drives of `q35`, and then the machine has neither network nor user), `boot=order=scsi0`, `agent=1`, `serial0=socket`, `ciuser`, `sshkeys` (URL-encoded), `ipconfig0`, tags, pool. A disk with `import-from` needs the storage, not a path: paths are only for root.
3. Resize the disk, start, wait for SSH.
4. SSH with a key made for this VM only: install `qemu-guest-agent`, Docker and the agent, set automatic security updates, set the firewall. Then pair the agent and remove the key from the VM. From then on only the agent is used.
   Trust: the SSH host key is unknown at the first contact. Accept it once, only for a VM this app created minutes ago, on the address it assigned, and store it.
5. Everything made by this app is tagged and lies in its own Proxmox pool. **The app changes and deletes only what is in that pool,** unless the person starts the action on a specific other machine.

Keep a template after the first VM so that the next ones take seconds.

## 6. Running it

| What | Automatic | Asks first |
|---|---|---|
| App container stopped by an error | Restarts, at most 3 times in 10 minutes, then an alert with the last log lines | |
| Certificate, DNS entry | Renews and repairs | |
| Backup | By schedule, checks each, raises an alert if one is missing | Deleting outside the schedule |
| System updates in app VMs | Security updates by night, restart in the maintenance window | Everything else |
| App updates | "Tell me" by default. Per app also "Install by itself at night": backup, update, health check, back to the old version on failure | A new main version, always |
| Disk nearly full | Says what uses it, cleans old images and logs of its own | Growing the disk, deleting data |
| Host down or restarted | Starts VMs in the right order: DNS, gateway, databases, apps | |
| Unknown change by hand | Shows it and keeps it | Taking it over or restoring |

**Never automatic:** deleting data, stopping something a person uses, changing a host's boot settings, opening a port to the internet.

## 7. Data

- Every app has one folder: `/srv/apps/<id>/` with `config/`, `data/`, `db/`, `secrets/`. Large shared data (films, music, photos) lies in named **libraries**, `/srv/libraries/<name>`, that several apps can use, each reading only or writing. Example: Jellyfin reads the films that another app writes.
- **A library as a network folder (D61).** One switch per library: "Open on your computer". Then the page shows the address for Windows, macOS and Linux, to copy. Only in the home network and VPN, each person with their own sign-in and rights, never as a guest without one. Off by default. An empty library offers it, because films have to get there somehow.
- **Apps that work together.** A recipe can name another app and what the two share: a library with one app writing and the other reading, and what happens when something new is there. Whoever installs one while the other is there gets one switch, "Connect with {name}", on by default. Connected apps show it on both pages and can be separated there, without losing data. The first pair is qBittorrent and Jellyfin (D62), all others: `docs/TOGETHER.md` (D67).
- App settings, "Data": how much, growing how fast, on which disk, last backup, "Export", "Move to another disk".
- **Backup in two layers:** the whole VM with Proxmox's backup, and per app a dump of its database with its configuration, so that one app can be restored alone. The recipe names the dump command. Libraries can be left out because of their size; then the app says so on that library.
- **A backup counts only after a test:** once a month the app restores one app's dump into a throwaway container and runs its health check. The result is on the Backup page.
- **Restore** is one page: choose app, choose time, see what will be lost, confirm (level 3). The current state is saved first.

## 8. Removing an app

Dialog with two clear choices: "Remove the app, keep its data" (default) and "Remove the app and its data" (level 3, last backup shown, backup kept 30 days). Afterwards nothing remains: container, network, NGINX site, certificate, DNS entry, connection, sidebar entry. A test compares the state before installation with the state after removal.

## 9. Existing machines

Someone may later add a host that already runs things. Everything found there is shown and can be used by hand. Nothing is moved or taken over. "I already have it" connects an existing app like an installed one, without the parts that need the agent.

## 10. Done when

- [ ] From a bare Proxmox to a signed-in Paperless-ngx with HTTPS name, backup and working pages: under 15 minutes, one command.
- [ ] Killing the server at each step of an installation ends in a finished or a cleanly undone installation. Automatic test.
- [ ] Each recipe: install, use, update, break, restore, remove. Nothing is left behind.
- [ ] A full disk, a missing memory reserve, a wrong DNS credential and a broken download each give a message that says what to do.
- [ ] Two installations at once do not disturb each other.
- [ ] The app touches nothing outside its pool in any test.
- [ ] No app VM has more than a quarter of its memory unused while its apps work, measured on the test machine.
- [ ] The same recipe works on a Docker host without Proxmox.

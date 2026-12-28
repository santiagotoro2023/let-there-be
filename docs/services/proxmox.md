# Proxmox VE

Phase 3. Group Machines. Also the ground on which everything else is installed: `docs/PROVISIONING.md`. Headline on Home: "{running} of {total} running".

## Read first

The API viewer of the owner's own host (`https://<host>:8006/pve-docs/api-viewer/`). It matches the installed version.

## Connection

- Base address `https://<host>:8006`, API under `/api2/json`. Usually a self-signed certificate: pin it.
- Header: `Authorization: PVEAPIToken=<user>@<realm>!<tokenid>=<secret>`. Tokens need no CSRF header.
- Fields in the form: address, token ID (`user@realm!name`), secret.
- Normally nobody types this: "Add host" gives one line for the Proxmox shell that creates role, user and token and hands them over.
- Cluster (D31): one address is enough. Nothing in code or interface may assume a single host: every guest, storage and task carries its node. `/cluster/resources` covers all nodes. Allow further addresses as fallback.

## Rights

The script `deploy/add-proxmox-host.sh` runs in the Proxmox shell, shows what it will do, and creates one user, one token with privilege separation (so **both** need the roles) and three roles:

| Role | On | Privileges |
|---|---|---|
| `let-there-be-view` | `/` | `VM.Audit Sys.Audit Datastore.Audit SDN.Audit Mapping.Audit Pool.Audit` |
| `let-there-be-manage` | `/pool/let-there-be` | `VM.Allocate VM.Clone VM.Config.Disk VM.Config.CDROM VM.Config.CPU VM.Config.Memory VM.Config.Network VM.Config.HWType VM.Config.Options VM.Config.Cloudinit VM.PowerMgmt VM.Snapshot VM.Snapshot.Rollback VM.Backup VM.Migrate VM.Console VM.GuestAgent.Audit Pool.Audit` |
| `let-there-be-store` | the chosen storages; `Sys.AccessNetwork` also on the node | `Datastore.Audit Datastore.AllocateSpace Datastore.AllocateTemplate Sys.AccessNetwork` |

Plus `SDN.Use` on the chosen network bridge and `Mapping.Use` on a GPU mapping if there is one. The names of these privileges differ between Proxmox 8 and 9 (`VM.Monitor` went, `VM.GuestAgent.*` came). The script reads the version and the list of privileges the host knows (`pveum role list` shows them) and leaves out what does not exist. Try each role on the test machine: remove one privilege after the other and see that exactly the expected function fails.

Managing guests outside the pool, and the host itself (users, network, updates, storage), is a second step: an owner switches on "Manage the whole host" and runs a second line that gives a second token the wider rights. Never ask for the password of `root@pam`. What Proxmox allows only to root is listed as impossible in the coverage file, with the command to run by hand.

## Calls

| For | Call | Right |
|---|---|---|
| Version, connection check | `GET /version` | any |
| What the token may do | `GET /access/permissions` | any |
| All nodes, guests, storage in one call | `GET /cluster/resources` | shows what is audited |
| Cluster state | `GET /cluster/status` | Sys.Audit |
| Node details, history | `GET /nodes/{node}/status`, `/rrddata` | Sys.Audit |
| Guest state, config, history | `GET /nodes/{node}/{qemu or lxc}/{vmid}/status/current`, `/config`, `/rrddata` | VM.Audit |
| Power | `POST .../status/start`, `shutdown`, `reboot`, `stop`; for VMs also `reset`, `suspend`, `resume` | VM.PowerMgmt |
| Snapshots | `GET`, `POST .../snapshot`; `DELETE .../snapshot/{name}`; `POST .../snapshot/{name}/rollback` | VM.Audit, VM.Snapshot, VM.Snapshot.Rollback |
| Backup now | `POST /nodes/{node}/vzdump` | VM.Backup, Datastore.AllocateSpace |
| List of backups | `GET /nodes/{node}/storage/{storage}/content?content=backup` | Datastore.Audit |
| Backup jobs | `GET /cluster/backup` | Sys.Audit |
| Tasks | `GET /cluster/tasks`, `GET /nodes/{node}/tasks/{upid}/status` and `/log` | own tasks, or Sys.Audit |
| Updates | `GET /nodes/{node}/apt/update` | Sys.Audit |
| Create, change, delete | `GET /cluster/nextid`; `POST /nodes/{node}/qemu` or `/lxc`; `PUT .../config`, `PUT .../resize`, `POST .../clone`, `/template`, `/migrate`; `DELETE .../{vmid}` | VM.Allocate, VM.Clone, VM.Config.*, VM.Migrate |
| Images | `POST /nodes/{node}/storage/{storage}/download-url`, `/upload` (`iso`, `vztmpl`, `import`) | Datastore.AllocateTemplate, and Sys.AccessNetwork on the node |
| Hardware | `GET /nodes/{node}/hardware/pci`, `/disks/list`; `GET /cluster/mapping/pci` | Sys.Audit; Mapping.* |
| Addresses of a guest | `GET .../qemu/{vmid}/agent/network-get-interfaces` | VM.GuestAgent.Audit |
| Firewall, HA, replication, SDN | `/cluster/firewall`, `/cluster/ha`, `/cluster/replication`, `/cluster/sdn`, and `.../firewall` per guest and node | see schema |
| Whole host, second token | `POST /nodes/{node}/status`, `/apt/update`, `/network`, `/storage`, `/access/*`, `POST /cluster/backup` | Sys.PowerMgmt, Sys.Modify, Datastore.Allocate, User.Modify |
| Console | `POST .../vncproxy` with `websocket=1` (containers: `termproxy`), then WebSocket `GET .../vncwebsocket?port=&vncticket=` | VM.Console |

Most writes answer with a task ID (UPID). An HTTP 200 only means "accepted". Follow the task until its status is `stopped` and read `exitstatus`. Only `OK` is success; warnings are shown as such.

Poll `/cluster/resources` every 10 seconds while someone is looking, every 60 otherwise. Tasks every 2 seconds while one runs. Never poll per guest.

## Pages

**List panel:** guests grouped by node, or by tag (switch in the filter). Row: name, ID in code font, status, CPU. Filter: running, stopped, VM, container, tag. Templates are hidden unless filtered.

**Guest:** title is the name. Line below: "VM 104 on pve1", plus tags. Main action: Start, or Shut down. Menu: Restart, Stop, Suspend, Snapshot, Back up now, Open in Proxmox.
- Overview: CPU, memory, disk and network as values with meters, a chart for the last hour, day or week, uptime, IP addresses (only with the guest agent; otherwise one sentence saying it is missing).
- Snapshots: tree, with "Take snapshot" (name, text, include memory).
- Backups: list with date, size, storage, protected or not. "Back up now". "Restore" as a new machine (level 2) or over the old one (level 3).
- Console: full width, buttons for Ctrl Alt Del, paste text, full screen. Loads noVNC only here.
- Hardware: CPU, memory, disks (add, grow, move, detach), network cards, passed-through devices, start order, cloud-init. Changes that need a restart are marked as waiting, as Proxmox does.
- Firewall, permissions, replication, HA: as tabs, shown if used or under "Advanced".
- Tasks: this guest's tasks, with the log.

**Create machine:** three questions for most people (what for, how large, name), everything else filled in and under "Advanced". Sources: cloud image, ISO, container template, clone, backup.

**Node:** load, memory, storage, disks with SMART, uptime, version, updates, services, network, shell, its guests. Restart and shut down (level 3) with the list of what stops.

**Cluster:** members, votes, HA, replication, backup jobs, pools, storages, users and rights of Proxmox.

**Storage:** all storages with used and free.

## Traps

- `shutdown` asks the guest politely and can hang without a guest agent or ACPI. Show the running task. After 60 seconds offer "Stop instead". Never do that automatically.
- `stop` is pulling the plug. Different word, different dialog.
- CPU in the API is a fraction of all cores (0.25 = 25%). Memory is in bytes.
- **Console with a token:** the schema allows it, but older versions answer 401 on the WebSocket. Test it on the owner's version as the first task of the console work. If it fails, show "The console needs a newer Proxmox version" with the link to the original. Do not fall back to storing a password.
- The console WebSocket runs through our server. Check session, `Origin` and right first. The ticket never reaches the browser's address bar or a log.
- Guests can move to another node. Look the node up from the last resource list before each call.
- A locked guest (backup running) refuses actions. Show the lock and the reason.

## Done when

- [ ] Start, shut down, restart, stop, snapshot, rollback and backup work on a `let-there-be-test-` VM, and each is in the activity log with the right result.
- [ ] A rejected right shows which privilege is missing.
- [ ] A node that is off is shown as such, and the others keep working.
- [ ] Stopping the VM this app runs on needs its name typed in.
- [ ] The console works, or the version limit is shown.
- [ ] A VM is created from a cloud image, a container from a template, both changed, cloned, backed up, restored and deleted.
- [ ] Pages and rights work with a cluster of two nodes, tried with two Proxmox installations inside VMs.
- [ ] The coverage file lists every entry of Proxmox's own menu.

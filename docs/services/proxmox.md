# Proxmox VE

Phase 3. Group Machines. Also the ground on which everything else is installed: `docs/PROVISIONING.md`. Headline on Home: "{running} of {total} running".

## Read first

The API viewer of the owner's own host (`https://<host>:8006/pve-docs/api-viewer/`). It matches the installed version.

## Connection

- Base address `https://<host>:8006`, API under `/api2/json`. Usually a self-signed certificate: pin it.
- Header: `Authorization: PVEAPIToken=<user>@<realm>!<tokenid>=<secret>`. Tokens need no CSRF header.
- Fields in the form: address, token ID (`user@realm!name`), secret.
- Normally nobody types this: the guide "Set up Proxmox" gives one line for the Proxmox shell that creates role, user and token and hands them over.
- Cluster (D31): one address is enough. Nothing in code or interface may assume a single host: every guest, storage and task carries its node. `/cluster/resources` covers all nodes. Allow further addresses as fallback.

## Rights

The script `deploy/add-proxmox-host.sh` runs in the Proxmox shell, says what it will do and asks, and creates one user and one key with privilege separation (so **both** need the roles). The line for the shell says how much the key may do:

- **Own machines** (the default): it sees everything and changes only what lies in the pool `let-there-be`. Four roles.
- **Everything**: the role `Administrator` on `/`.

Running a new line again replaces the key and its rights, so this can be changed at any time in either direction. There is one key, not two: a second one would only have to be looked after as well.

| Role | On | Privileges |
|---|---|---|
| `let-there-be-view` | `/` | Everything that only looks: `VM.Audit VM.GuestAgent.Audit Sys.Audit Sys.Syslog Datastore.Audit SDN.Audit Mapping.Audit Pool.Audit` |
| `let-there-be-manage` | `/pool/let-there-be` | All `VM.*` rights, and `Pool.Allocate`. Running something inside is part of it, but only in machines that we have made: it renews the agent there with an update (`docs/AGENT.md`). Whoever holds the key could change the disks of these machines anyway |
| `let-there-be-store` | `/storage` | `Datastore.Audit Datastore.AllocateSpace Datastore.AllocateTemplate` |
| `let-there-be-use` | `/nodes`, `/sdn`, `/mapping` | `SDN.Use Mapping.Use Sys.AccessNetwork`, and what looks at them |

The list in the script counts. The names of these privileges differ between Proxmox 8 and 9 (`VM.Monitor` went, `VM.GuestAgent.*` came). The script asks the host which ones it knows and leaves out the others. Only 9.3 has been tried.

Never ask for the password of `root@pam`. What Proxmox allows only to root is listed as impossible in the coverage file, with the command to run by hand.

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
| Addresses of a guest, its system, how full it is inside | `GET .../qemu/{vmid}/agent/network-get-interfaces`, `/get-osinfo`, `/get-fsinfo` | VM.GuestAgent.Audit |
| An entry's work, at once | `POST /nodes/{node}/vzdump` with what the job says, `/cluster/notifications/targets/{name}/test`, `/nodes/{node}/replication/{id}/schedule_now`, `/access/domains/{realm}/sync`, `PUT /access/users/{userid}/unlock-tfa` | those of the entry |
| Firewall, HA, replication, SDN | `/cluster/firewall`, `/cluster/ha`, `/cluster/replication`, `/cluster/sdn`, and `.../firewall` per guest and node | see schema |
| Whole host, with the rights for everything | `POST /nodes/{node}/status`, `/apt/update` | Sys.PowerMgmt, Sys.Modify |
| Everything a host keeps in lists: network, users, storages, backup jobs and 53 more | the table `places` in `connectors/proxmox/lists.ts` has the path and the right of each | see there |
| What a form can offer | `/hardware/pci`, `/hardware/usb`, `/cluster/notifications/targets`, `/cluster/firewall/macros`, `/access/roles/Administrator` (`choices.ts`) | Sys.Audit |
| What a storage can be made of | `GET /nodes/{node}/scan/nfs`, `/cifs`, `/iscsi`, `/nvmeof`, `/lvm`, `/lvmthin`, `/zfs` | Datastore.Allocate on `/storage`, so only the key for everything |
| Where updates come from | `GET`, `POST`, `PUT /nodes/{node}/apt/repositories` (switch one, add one of the known ones by its handle) | Sys.Audit, Sys.Modify |
| A certificate of one's own | `POST`, `DELETE /nodes/{node}/certificates/custom` with `restart=1` | Sys.Modify |
| One disk | `GET /nodes/{node}/disks/smart`, `POST /disks/initgpt` | Sys.Audit, Sys.Modify |
| Console | `POST .../vncproxy` with `websocket=1` (containers: `termproxy`), then WebSocket `GET .../vncwebsocket?port=&vncticket=` | VM.Console |

Most writes answer with a task ID (UPID). An HTTP 200 only means "accepted". Follow the task until its status is `stopped` and read `exitstatus`. Only `OK` is success; warnings are shown as such.

Poll `/cluster/resources` every 10 seconds while someone is looking, every 60 otherwise. Tasks every 2 seconds while one runs. Never poll per guest.

## Pages

**List panel:** guests grouped by node, or by tag (switch in the filter). Row: name, ID in code font, status, CPU. Filter: running, stopped, VM, container, tag. Templates are hidden unless filtered.

**Guest:** title is the name. Line below: "VM 104 on pve1", plus tags. Main action: Start, or Shut down. Menu: Restart, Stop, Suspend, Snapshot, Back up now, Open in Proxmox.
- Overview: CPU, memory, disk and network as values with meters, a chart for the last hour, day or week, uptime, IP addresses, the system and how full its disks are from inside (only with the guest agent; otherwise one sentence saying it is missing). Several machines at once: ticked in the table, then start, shut down or back up. Protected ones are left out and named.
- Snapshots: tree, with "Take snapshot" (name, text, include memory).
- Backups: list with date, size, storage, protected or not. "Back up now". "Restore" as a new machine (level 2) or over the old one (level 3).
- Console: full width, buttons for Ctrl Alt Del, paste text, full screen. Loads noVNC only here.
- Hardware: CPU, memory, disks (add, grow, move, detach), network cards, passed-through devices, start order, cloud-init. Changes that need a restart are marked as waiting, as Proxmox does.
- Firewall: a switch, rules, address sets, names for addresses, settings and the log. It belongs to whoever manages the machine, not to the host. Permissions, replication and HA are under Administration.
- Tasks: this guest's tasks, with the log.

**Create machine:** three questions for most people (what for, how large, name), everything else filled in and under "Advanced". Sources: cloud image, ISO, container template, clone, backup.

**Node:** load, memory, storage, disks with SMART, uptime, version, updates, services, network, shell, its guests. Restart and shut down (level 3) with the list of what stops.

**Cluster:** members, votes, HA, replication, backup jobs, pools, storages, users and rights of Proxmox.

**Storage:** all storages with used and free.

**Administration:** everything else, at `/a/<app>/admin`. A search over nine groups, one page for each of the 57 lists, and one form that builds itself from what the host says about its own calls. So a new version of Proxmox brings its new settings along. What we add by hand, in `services/proxmox/lists.ts`, `picks.ts` and `entryWords.ts`: which columns a list shows, which settings come first, names in both languages, and where something is chosen and not typed (machines, hosts, empty disks, devices, privileges, schedules, dates). Without the rights for everything the pages can be looked at, and say which right is missing.

## Traps

- `shutdown` asks the guest politely and can hang without a guest agent or ACPI. Show the running task. After 60 seconds offer "Stop instead". Never do that automatically.
- `stop` is pulling the plug. Different word, different dialog.
- CPU in the API is a fraction of all cores (0.25 = 25%). Memory is in bytes.
- **Console with a token:** works on 9.3.1, for `vncproxy` and `termproxy`, with the key in the header of the WebSocket too. Older versions may answer 401 there. Do not fall back to storing a password.
- The console WebSocket runs through our server (`consoles.ts`). The ticket never reaches the browser or a log.
- `termproxy` wants `<user>:<ticket>` and a new line first and answers `OK`. Then keys go as `0:<bytes>:<text>`, the size as `1:<columns>:<rows>:`, and `2` keeps it awake. A virtual machine needs a serial port for it.
- `vncproxy` with `websocket=1` gives a password of its own beside the ticket. A machine that is off only hangs up, so the state is looked at first.
- The command line of a host needs `Sys.Console`, which only the key for everything has, and then asks for a user of the host: only `root@pam` itself gets in without.
- A text is typed into a screen as places on a keyboard, so the layout inside the machine decides (`ui/typing.ts`). Tried with every printable character in three layouts.
- A rule for a path replaces what comes from the paths above, it does not add to it. So a user that had `/nodes` with few rights keeps few rights there, whatever `/` says. The script gives everything on each path it has ever named.
- A restart waits up to its `timeout` for the system inside, and until then "Switch off" fails with "can't lock file". So switching off ends such a restart first. Proxmox then still remembers that it wanted one, and starts the machine again after the next stop, so a second one follows (`power.ts`). For the same reason a restart cannot be cancelled with us.
- A virtual machine that starts within a second of its end is locked for half a minute: the tidying up after the old one takes the new one for it. So we wait two seconds before we start one that we have just switched off.
- For Proxmox a restart is over when the machine is off. The new start is a task of its own, about a second later, and can fail. We say "restarted" when it runs.
- **Never stop a task that makes a machine.** Proxmox kills it after 5 seconds, and if it had not tidied up by then, a rest with `lock: create` stays that no key can delete, only `qm unlock` as root. Undoing waits for the end and then deletes.
- **Never search for shares with a password.** `/scan/cifs` and `/scan/pbs` take it only in the address, and the host writes every address into `/var/log/pveproxy/access.log`. A GET with a body is refused. So we ask as a stranger, and of a Proxmox Backup Server the name of the datastore is typed. A silent SMB server answers with an empty list, not with an error.
- **A backup job has no call that runs it.** Its values go to `vzdump` on each host that is online, without those that only say when. `vzdump` refuses what it does not know, so only what its description names is sent.
- **Unlocking a second factor** answers "no such user" for somebody who has none. It is offered only when `/access/tfa` says `totp-locked` or `tfa-locked-until`.
- Guests can move to another node. Look the node up from the last resource list before each call.
- A locked guest (backup running) refuses actions. Show the lock and the reason.
- Shortly after a machine was stopped, the next stop can fail with "can't lock file ... got timeout". Proxmox is still busy with it. We say so (`busy`); trying again later works.
- `tags` on a new machine needs `VM.Config.Options` before the machine lies in the pool, so the call answers 403. Set them afterwards.
- **The name servers of a host** are replaced as a whole: what is not said again is gone. So all of them are sent each time.
- **A mapping** (`/cluster/mapping/*`) calls its `map` optional on a change and then fails without it. It is sent each time too.
- **Lists come back in any order**: `iso,vztmpl` can be `vztmpl,iso` the next time.
- **A rule moves before the one that is at `moveto` now.** One place up is its place minus 1, one place down its place plus 2.
- **Network and virtual networks** are only written down until `PUT /nodes/{node}/network` or `PUT /cluster/sdn`. The page shows what waits, and applying the network of a host is level 3: a wrong address locks everybody out.
- **A storage made of a disk** is deleted with `cleanup-config` and `cleanup-disks`. Otherwise its storage entry stays without a disk, and the disk cannot be used again.
- **A firewall rule of a machine counts only if three things are on:** the firewall of the cluster, that of the machine, and `firewall=1` on each of its network cards. The page says which one is missing.
- **`/journal` always answers with gzip,** also to someone who asks for none. Its first and last line are marks for going on, not lines of the log. `/firewall/log` counts from its beginning, and writes "no content" into an empty one.
- **An upload** needs its size up front and the values before the file. Proxmox keeps the file in `/var/tmp` first, so the system disk needs room for it too. It looks at the ending only after it has everything, and writes over a file with the same name without a word: we look at both before (`mayArrive`).
- **An image can only be deleted** with the rights for everything (`Datastore.Allocate`), but added with the usual ones.
- **A new certificate:** for about 6 seconds old and new workers of the host answer beside each other, each with its own certificate. Whoever changes it through us has told us the new one over the old, trusted connection, so for 20 seconds both count (`reissued`), then only the new one. A certificate that changed any other way still has to be confirmed by somebody.
- **A fresh host gets no updates** without a subscription, and says so only when it is asked for updates. Free is the handle `no-subscription`, and one for the version of Ceph that is entered.
- **For `root@pam` alone**, whatever rights a key has: ACME accounts, emptying a disk that has something on it, installing updates, joining a cluster. The pages say so and give the command.
- What a machine can be told differs between versions. The page asks the host itself: `/pve-docs/api-viewer/apidoc.js` describes every field (`schema.ts`).

## Done when

- [ ] Start, shut down, restart, stop, snapshot, rollback and backup work on a `let-there-be-test-` VM, and each is in the activity log with the right result.
- [ ] A rejected right shows which privilege is missing.
- [ ] A node that is off is shown as such, and the others keep working.
- [ ] Stopping the VM this app runs on needs its name typed in.
- [ ] The console works, or the version limit is shown.
- [ ] A VM is created from a cloud image, a container from a template, both changed, cloned, backed up, restored and deleted.
- [ ] Pages and rights work with a cluster of two nodes, tried with two Proxmox installations inside VMs.
- [ ] The coverage file lists every entry of Proxmox's own menu.

# The agent

`let-there-be-agent` is one small program that runs on every machine where Let There Be has to do something: in app VMs beside Docker, on the gateway beside NGINX, on the VPN. Plain NGINX, WireGuard and OpenVPN have no management API, and Docker's must not be opened to the network. A mistake here can cut off every service, so this file is stricter than the others.

Each module has a key of its own, which opens only that module (`enroll <module>`), so one machine can serve two apps. One program, seven modules, switched on one by one: `docker`, `bridges`, `nginx`, `certificates`, `wireguard`, `openvpn`, `ollama`. Agents in VMs made by Let There Be are installed and paired by themselves (`docs/PROVISIONING.md` section 5). Several agents run in one lab.

## Where it runs (D28)

| The service is | The agent runs | Test and reload |
|---|---|---|
| On a VM, LXC container or host | There, as a systemd service | `nginx -t`, then HUP to the master process |
| In a Docker container | On the Docker host, as a systemd service | `docker exec <container> nginx -t`, `docker exec <container> nginx -s reload` |

In the Docker case the configuration **folder** must be mounted, not single files. The agent replaces files by renaming, and a single mounted file would keep pointing at the old one. The installer checks this and stops with an explanation.

**Installing on a machine that already exists.** The app builds the command: Settings, Agents, "Add agent" shows one line to run on that machine. The guide of an app that needs it ("Set up WireGuard") shows the line, with a code that works once and for 15 minutes. It runs `deploy/add-agent.sh`, which says what it will do and asks, downloads the binary from this app and not from the internet, checks its SHA-256, writes the systemd unit and hands address, fingerprint and key over. `let-there-be-agent-remove` removes everything except the configuration. The owner runs this command; you never do, except on test machines made for it.

## Building it

Go 1.27.5, standard library only, one static binary for amd64 and arm64, folder `agent/`. Build and test in the image `golang:1.27.5-trixie`; Go is not installed on the build machine.

**Pairing.** `let-there-be-agent enroll` creates its own TLS certificate and a 256-bit token, prints both once and keeps only the hash of the token. The installer hands them to this app over a connection whose certificate stands in the pasted line, together with the code. So nobody types or compares anything.

**On a machine that we made** (`core/placing.ts`): a key for SSH is made for this one machine, sealed in the task, used once, taken off the machine, and then thrown away here too. The same installer runs, with the program and the report as files (`own=yes` also switches on security updates by themselves).

**Renewing it** (`core/renewing.ts`, D79). Each answer of `GET /status` says which version the agent is. If that is older than Let There Be:

- **On a machine that we made**, a task renews it by itself, one machine after the other, once for each version. Through Proxmox (`agent/file-write` in parts of 60 KiB, then `agent/exec`), the program and the same installer go into `/run/let-there-be-renew`. The installer runs there with `renew=yes` as a service of its own, because it may renew the guest agent as well. It keeps the key and all settings, and if the new agent does not answer within ten seconds, the one from before comes back. Then we ask the agent itself for its version. If anything fails, the task stays in the list with "Try again", and an alert says so. Which machine it is stands in `connections.machine`. `connectors/proxmox/inside.ts` goes only into virtual machines in our pool, also if the key may do everything.
- **On any other machine** we do not get in. An alert and the settings of the app say so, and "Renew" there shows a new line.

The agent itself never takes a program from anybody, because its key would then open more than its module.

**Network.** Port 9443, TLS, only with the token, and only from one address: the first that comes with a new token (for IPv6 its /64). If this app moves, the agent answers `agent_address`, and a new line on that machine connects it again.

**Rights.** Controlling Docker is root on that machine, and writing NGINX configuration is practically root, because the master process runs as root and follows the files. Say this plainly in the app and in the README.

- systemd: `NoNewPrivileges=yes`, `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp=yes`, writable only the configuration folders, the agent's state folder and what the modules need. Start with an empty capability set, add only what a test proves necessary, write down why.
- No shell. Fixed argument lists. Nothing from a request becomes part of a command without a strict check of its form.
- Paths are resolved including symbolic links and must lie inside the allowed folders.
- Refused in new text, kept where they already stand: `load_module`, `perl`, `perl_modules`, `perl_require`, `perl_set`, `js_import`, `js_path`, `ssl_engine`, `daemon`, `user`, `pid`, `master_process`, `working_directory`, log paths outside the log folder, `include` and certificate paths outside allowed folders. This stops accidents and simple misuse. It is no sandbox, and the documentation says so.
- Private keys are never read out.

## Calls

JSON over HTTPS, prefix `/v1`.

| Call | Does |
|---|---|
| `GET /status` | Agent version, modules, state of each |
| `GET /nginx` | Everything at once: version, running or not, whether the files would start again and what is wrong in them, folder, the change that waits for an answer, files with SHA-256, sites with names, addresses, targets, forwarded ports and whether this NGINX can do that, certificate, file and line |
| `GET /nginx/replies` | Asks every app behind a site, and every machine behind a TCP port, whether it answers |
| `GET /nginx/log?path=` | The end of a log, only inside the log folder |
| `GET /nginx/changes`, `/{id}` | The last 100, and the files before one of them |
| `POST /nginx/test` | Whole new files, each with the SHA-256 it is based on. Tests them and changes nothing |
| `PUT /nginx` | The same files. Tests, writes, reloads, then waits for an answer |
| `POST /changes/{id}/keep`, `/rollback` | The answer, for every module |
| `POST /nginx/start` | Starts it |
| `GET`, `POST /nginx/certificates` | List with names, issuer, expiry, files, used by, what went wrong; the way to get them (never its values, only which are set); which one is being got. `POST` gets one and gives back the ID of the job |
| `PUT /nginx/certificates/way` | Authority, root, email, DNS provider with its values, DNS servers to ask, wait |
| `PUT`, `DELETE /nginx/certificates/{name}`, `POST .../{name}/renew` | Import or replace, delete one that no site uses, renew now |
| `GET`, `DELETE /nginx/jobs/{id}` | How far getting one is, and what `lego` says. `DELETE` stops it |
| `/wireguard...`, `/openvpn/...` | See `docs/services/vpn.md` |
| `GET`, `PUT /ollama`, `GET /ollama/log`, `/ollama/api/...` | Settings of the server, what it wrote down, and everything that Ollama itself answers (`docs/services/ollama.md`) |
| `/docker/...`, `/bridges/...` | See below |

## Docker module

It talks to Docker's local socket. It accepts **whole installations, not Docker commands**:

| Call | Does |
|---|---|
| `PUT /docker/apps/{id}` | Desired state of one app: the checked recipe with its answers. The agent checks it again against the limits in `docs/RECIPES.md`, compares, and brings Docker there. Repeating it changes nothing |
| `POST /docker/apps/{id}/start`, `/stop`, `/restart` | One app or one of its containers |
| `DELETE /docker/apps/{id}` | Containers and networks. Data only with `data=delete` and the confirmation token of level 3 |
| `GET /docker/apps`, `/{id}` | State, health, image digests, memory, disk |
| `GET /docker/apps/{id}/logs`, `/stats` | Streams |
| `POST /docker/apps/{id}/dump`, `/restore` | The commands named in the recipe |
| `GET /docker/apps/{id}/console` | Shell in one container, only for owner and admins, logged |
| `GET /data` | Folders of apps and libraries with sizes and growth |

Containers are recognised by the labels `let-there-be.app` and `let-there-be.recipe`. Containers without them are shown, never changed. If this app is gone, everything goes on running, and a plain `compose.yaml` written beside each app lets a person take over by hand.

## Bridges module

A bridge gives an app an API that it lacks (D26). It is a small Go package in `agent/bridges/<app>/` with a fixed set of calls. See `docs/CONNECTORS.md`.

## The change procedure

Tried on a real NGINX 1.24: while a broken file is on disk, the running NGINX keeps serving the old configuration, even if it receives a reload. The danger is the next restart. So a broken file must never stay on disk.

1. **Lock.** One change at a time per agent. A second one gets `conflict`.
2. **Compare.** A file's SHA-256 is not the expected one: somebody changed it by hand. Refuse and show the difference.
3. **Check** the refused directives.
4. **Journal.** Full copy of the configuration folder and a journal entry on disk, both flushed.
5. **Write** each file under a temporary name in the same folder, flush, keep owner and mode, rename.
6. **Test** with `nginx -t`. The exit code decides. The text comes on standard error; return file and line from it.
7. Test failed: restore the copy, test again, close the journal entry, report. Nothing was reloaded.
8. `POST /changes` always restores after the test. Only `apply` goes on.
9. **Reload.** Check that the worker processes were replaced within 10 seconds and the error log has no new `[emerg]` line.
10. **Probe.** Ask every site that answered before, over the local address with the right `Host` and server name. Broken means: it answered before, and now it does not or gives 502, 503 or 504.
11. A probe fails: roll back at once and report which site.
12. **Countdown.** 60 seconds. The browser shows "Keep this change?" and sends `keep` only on a click. No click, a closed browser or a lost connection means rollback, as with a computer's display settings.
13. The agent rolls back by itself, so it works even if the app is no longer reachable.
14. **After a crash or power cut** the agent reads the journal first and rolls back an unfinished change before anything else.

The settings of Ollama use the same procedure without the countdown: nobody comes in through them, and the probe says whether it works.

Changes of the WireGuard and OpenVPN **server** configuration use the same procedure with their own test and probe. Adding or removing one VPN client does not need the countdown.

The last 100 copies are kept. "Go back to this version" runs the same procedure.

## Certificates

- Issued with the ACME client `lego` (MIT, v5.10.3) as a separate program with a pinned version and checksum, called with a fixed argument list. `deploy/add-agent.sh` puts it to `/usr/local/lib/let-there-be/lego`. The DNS providers `exec` and `manual` are refused, because one runs any program. Read its documentation for this version before writing the call; the options changed between major versions.
- **DNS challenge** by default: it works without an open port and gives wildcard certificates, also for names that exist only in the internal DNS. Needs an API credential for the domain's DNS (O3), limited to that one zone, stored in a file only the agent can read and never returned.
- **HTTP challenge** only if port 80 is reachable from the internet. The page says so. Every site made here answers it, also one that sends everybody on to https.
- With Let's Encrypt, the first certificate after a change of the way is tried on its staging server. The real one has strict limits.
- Renewal: daily check, renew when a third of the lifetime is left, never assume 90 days. Then reload through the change procedure, without the countdown but with probe and rollback. Failure raises an alert at once and again at 7 days.
- Certificates that another tool issues (certbot, acme.sh) are shown and watched, not touched. "Take over" is a separate, explicit step.
- Import of own certificates: check that key, chain and names belong together.

## Done when

- [ ] Killing the agent (`kill -9`) after each of steps 4 to 12 leaves a working NGINX and a valid configuration on disk. Automatic test.
- [ ] Without a click the change is gone after 60 seconds, also with the app switched off.
- [ ] A change by hand is noticed and never overwritten.
- [ ] A change that breaks the app's own address is rolled back.
- [ ] Runs in all three places: host, VM or LXC, Docker host. Tested with NGINX stable and mainline.
- [ ] A certificate is issued on staging and then for real, and an artificially old one renews itself.
- [ ] `uninstall` leaves a working NGINX.

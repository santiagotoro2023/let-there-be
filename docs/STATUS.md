# Status

**Active phase:** 4 (agent, WireGuard, NGINX; branch `phase-4-agent`), brought forward before the rest of phase 3 (D75). Before it came the first half of phase 6 (Ollama and the helper, D72). Phase 2 is finished.

**Done:** phase 0. Machine check passed, all six reference images present and seen, all documents read, contradictions between them fixed (see Surprises).

Phase 1, point 1 (workspace and checks) and point 2 (tokens, fonts, licence file, contrast test). Point 3 except for one picture: nine background pictures, the grain and the logo (`scripts/artwork/`, the hand, D60). Point 4: the shell and all components in `apps/web/src/ui/`, seen at `/dev/gallery`, with browser tests in `tests/e2e/`. Point 5: the six reference screens rebuilt at `/dev/twins/1` to `/6`; `node scripts/twins.mjs` measures them against the originals, every line is within 2px (needs `pnpm dev`).

Point 6: all main screens, clickable, with sample data. They are kept under the Git tag `prototype`.

Points 7 and 8: every page seen in both languages, at three widths and densities. Critique, walks and measurements below.

**Not done:** a picture of a rose window (none found under CC0 yet, `DESIGN.md` section 9 lists it).

**Surprises:** contradictions found while reading, fixed on 29.12.2026:

- Column widths in `DESIGN.md` did not match Hermes or the screenshots (D56).
- AdGuard Home was needed in the wizard long before its recipe was planned (D57).
- Invited people could not skip the second factor, although only owner and admins must have one (D37).
- The helper's icon had two places. It is in the rail.
- The contrast test corrected the blue link colour, the hover of the accent button and the selected card with bright accents. White uploads are held back behind the rail (`DESIGN.md` sections 3 and 9).
- Measured in the screenshots and corrected in `DESIGN.md`: logo size, first rail button, row heights, small buttons, panel buttons, composer colour, gaps between sections, and that the dark end of the artwork is a tone of the accent instead of black.
- The selected card in the list panel is indigo in the reference, because it takes the colour of that agent. Ours takes the accent.
- Chat text size, unit of memory and two section numbers differed between files.

**Phase 2** (finished, tag `phase-2`):

| Point | State |
|---|---|
| 1 Server, database, migrations, configuration check | done |
| 2 Sign-in, passkeys, codes, recovery, sessions, zones | done, also in the browser: wizard steps 1 to 4, sign-in, account page, "sign in again", "Sign out" in the rail |
| 3 People, groups, roles, rights, invitations | done. Server tested, with a table over every route (`http/routes.test.ts`). Single sign-on tested against the real Keycloak 26.8.4 (`pnpm test:real`). Pages for users, groups, roles, rights per app, single sign-on and networks are real |
| 4 Credentials, calls to services, activity log | done. The credential store (`core/credentials.ts`) waits for the first connector to use it. Deleting a person, resetting factors, removing a provider and opening the internet need a confirmation from the server |
| 5 Tasks, scheduler, events, alerts | done. Open pages follow what others change, the status bar says when the server is gone, alerts are real. The chip for tasks counts real ones and leads to the activity; the list with steps comes with the first real task (point 8, the backup) |
| 6 Connectors, tiles, catalogue, connecting, embedding | tiles, catalogue (102 apps, each with its logo), connecting, embedding, settings per app: done, on the server and in the browser. 70 apps have their usual port, read in the project's own files. `detect` comes with each app's recipe (`docs/CATALOGUE.md`). The gate for actions and protected things comes with the first connector that has an action (phase 3) |
| 7 Customising | done: settings per person on the server, defaults for everyone with fixed ones, undo of the last change, export and import, the tour once per person. The sidebar: own groups, names, icons, pins, hiding (`apps/web/src/app/sidebar/`, Settings, Sidebar). Home: more pages with tabs, settings per widget, note, bookmarks, chosen favourites and quick actions (`apps/web/src/pages/home/`, `widgets/`). Look: interface size, fonts, strength of cards and lines, a picture that changes daily, own pictures as background and as icons of apps (`core/uploads.ts`), own looks with a name, as a file or offered to everyone, start page, keys of one's own for every shortcut (`app/keys.ts`), and what the bell speaks of: per app and per kind, at once, later or never, with quiet hours (`app/hearing.ts`). Lists keep columns, order, widths, sorting and named filters (`app/lists.ts`; give a `Table` the `arrangement` of `useList('<name>')`). Pages of `app/pages.ts` can be pinned, groups unfold in the sidebar with names, and the search has favourites (`Ctrl D`). The app's own texts can be changed one by one (Appearance, Expert; `i18n/index.ts` puts them over ours). Section 2 of `docs/CUSTOMISING.md` is built. Of section 6, only "everything by keyboard alone" is not gone through yet; the extremes are in `tests/e2e/extremes.spec.ts`. Start page, tabs and refresh interval per app come with the first connector that has pages (phase 3) |
| 8 | done: image, installer, command on the machine, backup, restore, update with its way back, pages for both |
| 9 | done: `ci.yml` (check, browser tests, image and `test-deploy.sh` on amd64 and arm64) and `release.yml`. Green on both processors. `release.yml` has never run, so its signature is untried; version 0.1.0 is out (D78) |
| 10 Sample data | done, brought forward: mixing real and made-up apps would have been wasted work |

Passkeys are tested in Chromium with its virtual authenticator, not yet with a real fingerprint reader. The commands `reset-access <name>` and `new-key` exist in `main.ts`; their place in the image follows in point 8.

All apps of the catalogue have their pixel logo (D65). The ecosystem is planned in `docs/TOGETHER.md` (D67).

**Phase 6, first half: Ollama and the helper** (branch `phase-6-ollama`, D72 to D74):

| Part | State |
|---|---|
| Every call and setting of Ollama 0.40.26 listed | done: `docs/coverage/ollama.md`, guarded by `scripts/check-coverage.mjs`. That file says what is still `next` |
| Gate for reads and actions of connectors | done: `core/actions.ts`, right, level, confirmation, log, long ones as tasks |
| Models: list, download, load, page with all parameters, save as new, copy, delete | done, also against a real Ollama |
| Chats: ask, stop, ask again, edit, search, settings per chat | done, with pictures, also against a real Ollama (pictures with `moondream:1.8b`). Searching the web is built (`core/web.ts`), but untried with a real account. Missing: reading aloud, dictating |
| Helper | done: Settings → Helper, the panel (`Ctrl J`), five tools of our own and those of Ollama, proposals with a card. `core/helper.ts`, `core/toolbox.ts`, `core/chats.ts`, `app/helper/`, `services/chat/Steps.tsx` |
| Server settings, account and cloud | done. The settings are shown with the reason why they cannot be changed yet; the account is untried with a real one |
| Trying a model, comparing two texts, the reading on Home, level `full` in the catalogue | done |
| Models from files, publishing, sound, decision models, several builds under one name | next, after the first Proxmox pages: most owners never need them |

A real Ollama for tests: `docker run -d --name let-there-be-ollama-test --memory 8g --memory-swap 8g --cpus 3.5 -p 127.0.0.1:11434:11434 ollama/ollama:0.40.26`, model `qwen3:0.6b`, then `pnpm test:real ollama`.

**Phase 3: Proxmox VE** (branch `phase-3-proxmox`, D72 to D74):

| Part | State |
|---|---|
| A real Proxmox VE 9.3.1 to test against, in a VM on this machine | done: `scripts/testlab/up.sh`, `docs/TESTLAB.md` |
| Connecting with one line, `deploy/add-proxmox-host.sh`, `core/hosts.ts` | done, also against the real one (`pnpm test:real hosts`): both kinds of rights, and from one to the other |
| The guide "Set up Proxmox", "Proxmox first" in Add app, the way by address and key | done: `pages/hosts/HostGuide.tsx`, at `/guide/proxmox/rights` |
| Machines: list, page, power, snapshots, backups, clone, move, delete, new from a ready system or template | done: `connectors/proxmox/`, `services/proxmox/`, the same tests against the fake and the real one (`suite.ts`) |
| Every setting of a machine | done: the fields come from the host's own description of its API (`schema.ts`), so nothing is left out |
| Hosts: load, storages, images with ready systems to download, tasks | done, reading and images |
| Protected machines and the one we run on | done: settings of the app |
| Consoles: screen, text, command line of a host, typing in a text, full screen | done, all three also against the real one: `core/consoles.ts`, `services/Console.tsx`. |
| Graphics cards: which there are, who has them, give and take away, in the settings of a machine and on the page of the host | done, against the real one with a second card in the lab: `connectors/proxmox/cards.ts`, `services/proxmox/Cards.tsx`. Choosing one while Ollama is installed comes with installing apps (phase 5) |
| The wizard asks where apps should run (step 5): shows the host it was installed from, or leads into the guide. Step 6 comes with installing apps | done |
| One command on a bare host: `install-on-proxmox.sh`, `let-there-be add-host`, `scripts/testlab/wipe-host.sh` | done, on the lab: about two minutes on a bare host. For everybody else with the first version (D78), `docs/SETUP.md` |
| Administration: network, users, storages, backup jobs, firewall, HA, virtual networks and the rest, 57 lists in one form; disks and their health; restarting and shutting down a host | done, against the real one (`pnpm test:real lists`, 41 tests): `connectors/proxmox/lists.ts`, `choices.ts`, `disks.ts`, `services/proxmox/AdminPages.tsx`. HA, replication and Ceph need more than one host and were only looked at |
| Where updates come from, with one click for a host without a subscription; a certificate of one's own for the host, and we go on trusting it | done, against the real one: `connectors/proxmox/upkeep.ts`, `services/proxmox/Sources.tsx`, `OwnCertificate.tsx` |
| Sending an image from the browser to a host, of any size, with a bar and a way to stop | done, against the real one: 700 MB passed through with 3 MB more memory. `takes` in `connectors/contract.ts`, `services/sending.ts` |
| The firewall of each machine: switch, rules, address sets, names, settings, log; and the log of each host | done, against the real one: pings were dropped and written down. `connectors/proxmox/guard.ts`, `FirewallTab.tsx`, `HostLog.tsx` |
| Things done at once: a backup job, a test message, a replication, a directory, a locked second factor; several machines started, shut down or backed up together; how full the disks of a machine are, from inside | done, against the real one: `runEntry` in `connectors/proxmox/lists.ts`, `Together.tsx`, `insideOf` in `machines.ts`. The second factor was unlocked by hand with the same call; a replication needs two hosts and was not tried |
| Searching for what a storage can be made of: NFS, SMB, iSCSI, NVMe over the network, LVM, LVM-Thin, ZFS | done, each against a real server in the lab (`scripts/testlab/shares.sh`): `findStorages` in `choices.ts`, `FindInput.tsx`. Not for Proxmox Backup Server: the host would write the password into its log |
| Ordering a certificate (ACME), two nodes, coverage list | open, after WireGuard and NGINX (D75) |

**Versions:** 0.1.0 is out and was installed in the lab with the line of the README. The tag `v0.2.0` has no release: its run found that `wg syncconf` now and then cuts off a device that is just sending (also without any change, 6 of 12 tries under load). The agent now touches only the devices that differ (`sync` in `agent/wireguard.go`). 0.2.1 brings that and the renewal of agents (D79). 0.2.2 corrects the installer: it left the guest agent of the new machine off until its next start, so the lines it shows at the end did not work. Tried in the lab with the button: 0.1.0 to 0.2.1 and 0.2.1 to 0.2.2, about 23 seconds each, and the agent of WireGuard followed by itself after about two minutes. Not tried: the agents of NGINX and Ollama following an update, and setting these two up with a published version. 0.3.1 (`v0.3.0` has no release: the older shellcheck on GitHub, 0.9.0, found something that 0.12.0 does not say, so look with both) answers what the owner found with 0.2.2 (W99 to W103): names of their own for every machine, storage and bridge as questions of the installer, 1 GB instead of 2 for our own machine, sixteen models with what speaks for and against each, "Try it" that can be stopped, and ports in NGINX (D81 to D84). Tried in the lab: the installer with wrong answers and with none, the ports with a real machine. Not tried: ports over UDP on a real machine (only with the real NGINX in a container), and the answers of most of the models (measured: qwen3.5:4b, bonsai-2:4b and 9b). The update from 0.2.2 to 0.3.1 took 19 seconds on a machine with 1 GB, of which 448 MB stayed free.

**Next step:** what the owner finds while testing their own installation (D78), then installing the other apps (phase 5), then what is open in that table and the rows marked `next` in `docs/coverage/ollama.md`, then the rest of `docs/PHASES.md`.

New settings go into `packages/shared/src/preferences.ts` and `apps/web/src/app/preferences.ts`; the pages for defaults and import list them from `pages/settings/settingWords.ts`. Texts that the first page does not need stand in `i18n/enLater.ts` and `deLater.ts`, and a test watches over that.

**What is still made up:** nothing. Pages of later phases are gone until their phase. To bring one back: `git show prototype:<path>`, for example `apps/web/src/services/proxmox/`, `pages/apps/InstallSheet.tsx`, `pages/setup/LabSteps.tsx` (wizard steps 5 to 10). Their texts are in `i18n/en.ts` and `de.ts` of the same tag; a test refuses texts that no page uses. The wizard ends after step 4 with the tour on Home.

**Found by Firefox and WebKit at the end of phase 2:** our own security policy blocked the styles of the code editor and of dragging in every browser, also Chromium (now a number per page, `ui/nonce.ts`, and every browser test fails when the policy blocks something). Dragged widgets swapped back while the pointer rested. Safari lets no keyboard into its field for colours (a field for the code stands beside it). Passkeys are untested in Firefox and Safari: only Chromium can pretend to have a reader.

**To remember:**

- Real Ollama: a failed download answers 200 and has `{"error"}` in its last line. A wrong option answers 500.
- Migrations: every change of the schema gets its own file (`npx drizzle-kit generate --name <what>` in `apps/server`). Old files are never made anew: there are databases with accounts in them, also `.dev/`. Do not delete `.dev/` without looking who is in it.
- Opened from another machine, `pnpm dev` has no HTTPS. Sign-in works there, passkeys do not.
- An ID of a removed app can be given again. Older lines in the activity log then carry the same ID.

To look at it from another machine: `DEV_ORIGIN=http://<address>:5173 pnpm dev --host 0.0.0.0`, then that address. The first page asks for the setup code, which the server prints when it starts. Delete `.dev/` to begin again, which also deletes the accounts in it.

**The walks** (`node scripts/walks.mjs`, pictures in `.review/walks/`). Seconds are estimated from clicks and letters, without the installation itself. Only a real person shows where somebody hesitates.

| Who | Wants | Steps | Seconds | Stumbled over, now fixed |
|---|---|---|---|---|
| Somebody new | Set up, then their Jellyfin in here | 17 | 60 | Nothing |
| The owner | An app, its settings, the users, by keyboard | 9 | 21 | Nothing |
| Guest | Jellyfin | 1 | 3 | Nothing |
| Member | Paperless-ngx | 3 | 6 | Nothing |

The walks of the prototype (installing, a machine, a log, a film, a document) come back with their pages. What they had shown is fixed there.

**Speed** (`pnpm build && node scripts/speed.mjs`, limits in `docs/UX.md` section 5):

| What | Measured | Limit |
|---|---|---|
| First content after opening | 256 ms | 1000 ms |
| Page change, data known | 45 ms | 100 ms |
| Reaction to a shortcut | 28 ms | 100 ms |
| Search, pages and actions | 14 ms | 150 ms |
| JavaScript of the first page | 226 KB | 250 KB |

Questions ("Delete?"), the list of shortcuts and "sign in again" load on demand; search and tour can follow into files of their own. A lint rule keeps zod out of the browser: values that both sides need are in `packages/shared/src/wire.ts`.

Not measured: scrolling 5,000 rows and pages with new data. Both need a real service.

**Critique** of Home, wizard, Add app and VM, in one pass: the wizard card jumped between steps and hid the figure, descriptions in Add app were cut off, widgets on Home hid their last line, times on the chart were cut off at the edge, yellow meters did not say what they mean. All fixed. Rejected: "AI purple" for the selected card and the 2px offset of the list title, both are as in Hermes.

All pages of point 6 exist and are clickable. Two endings show what goes wrong: a target or a domain that ends in `.invalid` is refused. Nextcloud fails to install.

Not in the prototype on purpose: size of the interface and choice of fonts (`docs/CUSTOMISING.md` section 2), the settings pages without a sample behind them, certificates and history of NGINX, trash and bulk edit of documents, attachments in chats, groups and pins in the sidebar. The list of DNS providers in the wizard is an example; phase 4 decides which ones work.

Run single browser tests with `pnpm exec playwright test <name>`.

**Phase 4: the agent, WireGuard, NGINX** (branch `phase-4-agent`):

| Part | State |
|---|---|
| The agent: pairing with one line, change procedure that undoes itself, WireGuard | done: `agent/`, tested with a real WireGuard (`scripts/test-agent.sh`, `scripts/test-agent-real.sh`) |
| WireGuard here: devices with code and file, limits, traffic, server, "Can I be reached?" | done: `connectors/wireguard/`, `services/wireguard/`, `tests/e2e/wireguard.spec.ts`, `docs/coverage/wireguard.md` |
| The guide, with a small machine made on the connected Proxmox | done: `pages/hosts/VpnGuide.tsx`, `core/placing.ts` |
| Updating agents, Settings → Agents | open |
| Installing Ollama on a machine of its own, with or without a graphics card, first model, settings of its server, log | done, tried on the real Proxmox. A real NVIDIA or AMD card is untested: the lab has none |
| Giving Ollama a card later, with its driver, and checking that it is used (`docs/PROVISIONING.md` section 4) | open |
| Updating Ollama from here | open |
| NGINX: the half in the agent, tried on Debian's, stable and mainline, also killed after every step | done |
| NGINX here: a machine of its own on Proxmox or an existing one, sites, files, logs, history | done: `connectors/nginx/`, `services/nginx/`, `pages/hosts/NginxGuide.tsx`, `tests/e2e/nginx.spec.ts`, `docs/coverage/nginx.md` |
| NGINX: certificates over the DNS or port 80, renewed by themselves, imported, proposed for a site, with alerts | done: `agent/certificates.go`, `connectors/nginx/certificates.ts`, `CertificatesPage.tsx`, `tests/e2e/nginx.spec.ts`, `places.real.ts`. Tried with a test authority; a real domain needs O3 |
| NGINX: DNS choice, NGINX in Docker, start and stop from here | open |
| OpenVPN: module, connector, pages, guide | waits, phase 9 (D77) |

The server needs `agent/dist`: run `scripts/build-agent.sh` after a fresh checkout. The image builds it itself.

## Phase log

| Phase | Started | Finished | Notes |
|---|---|---|---|
| 0 | 29.12.2026 | 29.12.2026 | Pushed on 29.12.2026 |
| 1 | 29.12.2026 | 29.12.2026 | Approved by the owner (D63) |
| 2 | 29.12.2026 | 29.12.2026 | Browser tests green in Chromium, Firefox and WebKit. Published later as part of 0.1.0 |
| 3 | 30.12.2026 | | Mostly done. The rest comes after NGINX and installing apps (D75) |
| 4 | 30.12.2026 | | Under way |

## Waiting for the owner

Questions and steps only the owner can do, with the date and what they block.


# Phases

**The order (D72).** The numbers stay, because many files name them. What is worked on goes like this:

| Turn | What | Phase |
|---|---|---|
| 1 | Foundation | 2 |
| 2 | **Ollama and the helper**: connect an Ollama that already runs, chat, models, choose which one the helper uses | 6, first half |
| 3 | **Proxmox**, with a guide of its own | 3 |
| 4 | **WireGuard, installing Ollama, NGINX, OpenVPN**, each on a machine of its own that we make, with the agent (D76) | 4, WireGuard and OpenVPN from 9, Ollama from 5 |
| 5 | Installing apps with Paperless-ngx | 5 |
| 6 | Hermes, then everything else in the order of the numbers | 6, second half, then 7 on |

Each of them gets its full integration as its service file describes it, not a smaller one because it comes early.

One phase at a time, in this order. After phase 1 you wait for the owner's yes. After every other phase you report and go on. When else to stop: `CLAUDE.md`.

**At the end of each phase**

1. Everything under "Done when" is true, and you have seen it, not assumed it.
2. The three walks from `docs/UX.md` section 4. Everything they found is fixed.
3. `docs/OWNER-WORDS.md`: go through every line. Update its state for what this phase touched. Anything you violated is fixed now, not later.
4. `pnpm check`, `pnpm e2e`, `pnpm build`, `pnpm audit`, size limits, `let-there-be-check` on every new page.
5. Merge into `main`, tag `phase-<n>`, push, update the installation on the test machine if there is one.
6. Update `docs/STATUS.md`, then report: what works, what does not, what the owner can try (at most five steps), open questions with recommendations. Under 200 words. Screenshots in `.review/phase-<n>/`.

---

## Phase 0: Preflight and questions

Use the `let-there-be-start` skill.

**Done when:** the machine check passes, all six reference images are present and seen, the few open questions are asked.

## Phase 1: Design

**Read first:** `DESIGN.md`, `docs/UX.md`, `reference/hermes/SOURCE.md` and the tokens there, `docs/SCREENS.md`, `docs/FIRST-RUN.md`, `docs/CUSTOMISING.md`, `docs/COPY.md`, `docs/NAMING.md`, `docs/ARCHITECTURE.md` (versions, folders). Look at all six reference images again.

1. Workspace, linting, tests, commands, checks for name, licences and secrets.
2. `tokens.css`, fonts, `THIRD-PARTY-LICENSES`. A test computes every text and background pair for all eight accents and 50 random custom ones, over a black and over a white picture, and fails below 4.5:1.
3. Artwork (`DESIGN.md` section 9) and the logo (D60).
4. Shell and all components, with the gallery.
5. **Twin test:** rebuild the six reference screens with our components, in `/dev/twins`, with neutral text. Screenshot at the same size, lay ours over the original, look at the difference. Repeat until frame, spacing, type, colours and states match. Differences in content, logo and pictures are expected; differences of more than 2px in position or a visible step in colour are not. These pages stay as a permanent test of the look.
6. For each main screen the six lines from `docs/UX.md` section 3, then the clickable page with sample data: the whole wizard and the tour, Home (all well, two problems, first day, edit mode), Add app and one app's page, an installation running and failed, hosts, map, a VM, a site with diff and countdown, a document, a chat with the helper open, an app's settings, Appearance, users and roles, sign-in, search.
7. English and German, 1024 to 1920 wide, three densities.
8. The three walks through the clickable version. `/impeccable critique` on Home, the wizard, Add app and the VM. `let-there-be-check` on every page.

**Done when:** the twin test passes and every page passes `let-there-be-check`.

**Stop here.** Show the owner:
- how to open it (`pnpm dev`, address of the build machine),
- the twins side by side with the originals,
- the wizard, Home, Add app, a VM and Appearance as pictures,
- the logo, large and at 16px,
- at most five questions.

Then wait for a yes. Expect several rounds, and treat each remark as true for all pages, not only the one it was made about. Write what you learned into `DESIGN.md` or `docs/UX.md`, so that it holds for everything that follows.

## Phase 2: Foundation

**Read first:** `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/CONNECTORS.md`, `docs/CUSTOMISING.md`, `docs/CATALOGUE.md`, `docs/FIRST-RUN.md`, `docs/TESTING.md`, `docs/OPEN-SOURCE.md`.

1. Server, database, migrations, configuration check at start.
2. Wizard steps 1 to 4, sign-in, passkeys, one-time codes, recovery, sessions, zones.
3. Users, groups, roles, rights with the route table test, invitations, single sign-on. Test SSO against a real provider in Docker (Pocket ID or Keycloak).
4. Credential store, HTTP client with pinned certificates, actions with confirmation tokens, activity log.
5. Tasks with steps that can be repeated and undone, scheduler, event stream, alerts.
6. Connector contract, tiles, catalogue with a file for every app, connecting an existing app, embedding.
7. Customising: preferences, sidebar, Home, widgets, looks, export and import. The tour.
8. Image, `deploy/`, backup, restore, update.
9. CI on GitHub: check, end-to-end, build for amd64 and arm64.
10. Delete `apps/web/src/sample/` and every use of it. Pages of later phases disappear until their phase. They are kept under the Git tag `prototype`: `git show prototype:<path>` brings one back when its phase begins.

**Done when:**
- [x] Every rule in `docs/SECURITY.md` has a passing test, or a later phase that brings both (`docs/coverage/security.md`).
- [x] An app added in the UI appears in the sidebar of everyone who may see it, without a reload, goes offline and comes back.
- [x] A guest with rights to one app sees nothing of the others: not in lists, search, counts, events, alerts or errors.
- [x] The database file and a backup contain no readable credential. Proven by searching the bytes.
- [x] A restore on an empty machine works. An update that breaks goes back by itself.
- [x] The lists in `docs/CUSTOMISING.md` section 6 and, for steps 1 to 4 and the tour, `docs/FIRST-RUN.md` section 4.

## Phase 3: Proxmox

**Read first:** `docs/TESTLAB.md`, `docs/services/proxmox.md`, `docs/PROVISIONING.md` sections 1, 2, 5.

1. Connect the test machine. Ask the owner to run the one line in its shell. Read its size and write it down.
2. `deploy/install-on-proxmox.sh`, `add-proxmox-host.sh`, `scripts/testlab/`.
3. Create the first VM through the API (section 5 there). This has never been tried: correct the document with what you learn.
4. Coverage list, reading pages, actions, consoles, creating and changing machines, backup and restore, whole host, cluster.
5. Hosts, storage and network pages, wizard steps 5 and 6.
6. The guide "Set up Proxmox" and the suggestion in Add app (`docs/SCREENS.md` section 6).

**Done when:** the list in `proxmox.md`, and from a wiped test machine one command leads to Let There Be running in its own VM with the host connected.

## Phase 4: Agent, NGINX, certificates, DNS

**Read first:** `docs/AGENT.md` twice, `docs/services/nginx.md`.

1. Agent with pairing, change procedure and crash tests, against NGINX stable and mainline.
2. Certificates: first with a test authority (Pebble), then the real one's staging, then the owner's domain. The last needs O3 and the owner, who types the DNS credential into the app.
3. Gateway, sites, files, history, diff and countdown, logs, DNS. Wizard step 7.
4. The installer for existing machines, tried on a VM, an LXC container and a Docker host.

WireGuard comes right after point 1 and before NGINX (D72): `docs/services/vpn.md`, its WireGuard half, with everything phase 9 asks for it. OpenVPN comes after NGINX (D76). Tailscale stays in phase 9.

## Phase 5: Installing apps, with Paperless-ngx

**Read first:** `docs/PROVISIONING.md`, `docs/RECIPES.md`, `docs/services/paperless.md`.

1. Docker and bridges modules of the agent.
2. The engine: recipes, checker, placement, all steps with undo, backup, dump, restore, update, remove, libraries, libraries as network folders (D61), apps that work together (`docs/PROVISIONING.md` section 7).
3. Paperless-ngx: recipe, `setup()`, connector, all pages.
4. The recipe of AdGuard Home, without its pages, because the internal DNS in the wizard needs it (D57). Until then the wizard offers only the other two ways.
5. Wizard steps 8 to 10. Map, Libraries, Backup and Updates pages.

**Done when:** both lists, in `PROVISIONING.md` and `paperless.md`, and the complete list in `docs/FIRST-RUN.md`. **This is the moment the product exists.** Take a day for the walk "Somebody new" from a wiped machine.

## Phase 6: Ollama, Hermes, helper

**Read first:** `docs/services/ollama.md`, `docs/services/hermes.md`, `docs/HELPER.md`.

**First half, right after phase 2 (D72):**

1. The Ollama connector for an instance that already runs: connection test, models, downloads, model page, chat.
2. Settings, Helper: which instance and which model it uses (`docs/HELPER.md`, "Which model").
3. The helper itself, with the gate for actions and what exists by then: connected apps and their state, alerts, activity, finding pages and settings. Every connector that comes later brings its own tools; without them it is not finished.

Its lists have to be done for everything that does not need an installation or another connector. What is left waits visibly in `docs/coverage/ollama.md`.

**Second half, after phase 5:** the recipe of Ollama, Hermes, `/mcp`.

## Phase 7: Jellyfin, torrents, requests and games

**Read first:** `docs/TOGETHER.md`, `docs/services/jellyfin.md`, `docs/services/qbittorrent.md`, `docs/services/requests.md`.

Jellyfin first, then qBittorrent, then the two connected (D62), then requests (D64), then RomM and games (D67). RomM needs its own service file first. The new pages are designed like those of phase 1 before they are built. All three lists have to be done.

## Phase 8: Nextcloud and the two budget apps

**Read first:** `docs/services/nextcloud.md`, `docs/TOGETHER.md`. `docs/services/actual.md`, `docs/services/firefly.md` (D68). Firefly's file has to be filled in first. Actual Budget before Firefly III, because its way in is the unusual one. Then the connections of the table in `docs/TOGETHER.md` that belong here.

## Phase 9: VPN and access from outside

**Read first:** `docs/services/vpn.md`, `docs/SECURITY.md` section 2. All three kinds. The test from another network needs the owner.

Phases 6 to 9 each go: recipe, coverage list, connector, reading, acting, settings of the service, widgets, search, rights, `let-there-be-check`, `pnpm recipe test`.

## Phase 10: Version one

1. Go through all coverage files. Finish everything marked "missing" in the services so far that can be done. This is the longest part of the phase and the reason it exists.
2. `/impeccable critique` and `let-there-be-check` on all pages again, together, so that the oldest page meets the same standard as the newest. Repeat the twin test.
3. Read all texts in both languages in one go, as a list.
4. Security: go through `docs/SECURITY.md` line by line and try to break each rule, with `/security-review` on the whole code.
5. Wipe the test machine and go from nothing to eight apps. Restore everything on another VM. Pull the plug during an installation, an update and a backup.
6. Everything in `docs/OPEN-SOURCE.md`. User documentation in both languages.
7. The complete `docs/OWNER-WORDS.md`: every line is done or has a reason the owner has read.

**Done when:** the owner has used it for seven days as the only way into the lab, and the list of annoyances is empty. Then `v1.0.0`. Work on phase 11 during those days.

## Phase 11: Description files and wave 1

1. The format for basic connectors, its checker with exact error messages, the editor in the app, documentation with one complete example.
2. Wave 1 from `docs/CATALOGUE.md`, each with `let-there-be-service`. Uptime Kuma or AdGuard Home first as a basic connector, to prove the format. If it needs a trick, change the format.

## Phase 12: Everything else, bit by bit

Recipes for as many apps as possible, then pages, five apps per wave, each with `let-there-be-service`. After each wave one release, and a check that sidebar, search, catalogue and Home still work with that many apps.

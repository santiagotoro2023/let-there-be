# Status

**Active phase:** 2 (foundation)

**Done:** phase 0. Machine check passed, all six reference images present and seen, all documents read, contradictions between them fixed (see Surprises).

Phase 1, point 1 (workspace and checks) and point 2 (tokens, fonts, licence file, contrast test). Point 3 except for one picture: nine background pictures, the grain and the logo (`scripts/artwork/`, the hand, D60). Point 4: the shell and all components in `apps/web/src/ui/`, seen at `/dev/gallery`, with browser tests in `tests/e2e/`. Point 5: the six reference screens rebuilt at `/dev/twins/1` to `/6`; `node scripts/twins.mjs` measures them against the originals, every line is within 2px (needs `pnpm dev`).

Point 6: all main screens, clickable, with sample data from `apps/web/src/sample/`.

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

**Phase 2 so far** (branch `phase-2-foundation`):

| Point | State |
|---|---|
| 1 Server, database, migrations, configuration check | done |
| 2 Sign-in, passkeys, codes, recovery, sessions, zones | done, also in the browser: wizard steps 1 to 4, sign-in, account page, "sign in again", "Sign out" in the rail |
| 3 People, groups, roles, rights, invitations | done. Server tested, with a table over every route (`http/routes.test.ts`). Single sign-on tested against the real Keycloak 26.8.4 (`pnpm test:real`). Pages for users, groups, roles, rights per app, single sign-on and networks are real |
| 4 Credentials, calls to services, activity log | done. The credential store (`core/credentials.ts`) waits for the first connector to use it. Deleting a person, resetting factors, removing a provider and opening the internet need a confirmation from the server |
| 5 Tasks, scheduler, events, alerts | server done and tested. In the browser: open pages follow what others change, and the status bar says when the server is gone. The alerts page and the list of tasks still show sample data: they become real with the first thing that raises an alert (point 6, an app that does not answer) and the first real task (point 8, the backup) |
| 6 Connectors, tiles, catalogue, connecting, embedding | begun. The catalogue is done: 102 files in `packages/catalogue/apps`, each with its logo, served by `GET /api/catalogue`. `defaultPort` and `detect` are still empty in all of them: look them up per app. **Missing:** everything else |
| 7 to 10 | not begun |

Passkeys are tested in Chromium with its virtual authenticator, not yet with a real fingerprint reader. The commands `reset-access <name>` and `new-key` exist in `main.ts`; their place in the image follows in point 8.

All apps of the catalogue have their pixel logo (D65). The ecosystem is planned in `docs/TOGETHER.md` (D67).

**Next step:** the rest of point 6: connector contract, tiles, connecting an existing app, embedding. The page "Add app" still reads `sample/catalogue.ts`. `docs/CONNECTORS.md` first. The status of an app is polled by a `Job` (`every` with `isWatched`), and raises alerts of the kind `silent`.

**What is still made up:** the apps and everything in them, tasks, alerts, wizard steps 5 to 10, and who may see which app in the sidebar (a small table by role in `sample/people.ts`; the rights set on the pages are real, but do not steer the made-up apps). "Sample data" in the status bar switches between their states.

**To remember:**

- Migrations: every change of the schema gets its own file (`npx drizzle-kit generate --name <what>` in `apps/server`). Old files are never made anew: there are databases with accounts in them, also `.dev/`. Do not delete `.dev/` without looking who is in it.
- Docker can hide who calls: with its helper process, visitors appear as the bridge's own address, which would count as Home. Decide and test this in point 8, before anything is reachable from outside.
- Opened from another machine, `pnpm dev` has no HTTPS. Sign-in works there, passkeys do not.
- Sign-in from the internet cannot be switched on yet: its checklist wants a backup, and backups come in point 8 (`checkInternet` in `core/networks.ts`).
- `grants.app` and the areas and actions of a right are not checked against real apps until point 6.

To look at it from another machine: `DEV_ORIGIN=http://<address>:5173 pnpm dev --host 0.0.0.0`, then that address. The first page asks for the setup code, which the server prints when it starts. Delete `.dev/` to begin again, which also deletes the accounts in it.

**The walks** (`node scripts/walks.mjs`, pictures in `.review/walks/`). Seconds are estimated from clicks and letters, without the installation itself. Only a real person shows where somebody hesitates.

| Who | Wants | Steps | Seconds | Stumbled over, now fixed |
|---|---|---|---|---|
| Somebody new | Photos off the phone, films on the TV | 21 | 65 | Nothing said how to get the photos off the phone. An address under a domain they had skipped. A message lay over "Install" |
| The owner | A machine, a log, a restart, a site, by keyboard | 14 | 33 | A machine's name and Enter offered a restart. No log to be found |
| Guest | One film | 4 | 9 | No film to be found. Running, version and network were on the page |
| Member | One document | 3 | 6 | Nothing |

Not walked: a file for the guest. Files come with Nextcloud (`docs/CATALOGUE.md`).

**Speed** (`pnpm build && node scripts/speed.mjs`, limits in `docs/UX.md` section 5):

| What | Measured | Limit |
|---|---|---|
| First content after opening | 304 ms | 1000 ms |
| Page change, data known | 48 ms | 100 ms |
| Reaction to a shortcut | 31 ms | 100 ms |
| Search, pages and actions | 14 ms | 150 ms |
| JavaScript of the first page | 247 KB | 250 KB |

The size is tight. Questions ("Delete?"), the list of shortcuts and "sign in again" load on demand. The sample data still goes away in this phase; search, helper and tour can follow into files of their own.

Not measured: scrolling 5,000 rows and pages with new data. Both need a real service.

**Critique** of Home, wizard, Add app and VM, in one pass: the wizard card jumped between steps and hid the figure, descriptions in Add app were cut off, widgets on Home hid their last line, times on the chart were cut off at the edge, yellow meters did not say what they mean. All fixed. Rejected: "AI purple" for the selected card and the 2px offset of the list title, both are as in Hermes.

All pages of point 6 exist and are clickable. Two endings show what goes wrong: a target or a domain that ends in `.invalid` is refused. Nextcloud fails to install.

Not in the prototype on purpose: size of the interface and choice of fonts (`docs/CUSTOMISING.md` section 2), the settings pages without a sample behind them, certificates and history of NGINX, trash and bulk edit of documents, attachments in chats, groups and pins in the sidebar. The list of DNS providers in the wizard is an example; phase 4 decides which ones work.

Run single browser tests with `pnpm exec playwright test <name>`.

## Phase log

| Phase | Started | Finished | Notes |
|---|---|---|---|
| 0 | 29.12.2026 | 29.12.2026 | Pushed on 29.12.2026 |
| 1 | 29.12.2026 | 29.12.2026 | Approved by the owner (D63) |
| 2 | 29.12.2026 | | |

## Waiting for the owner

Questions and steps only the owner can do, with the date and what they block.


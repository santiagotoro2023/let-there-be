# Architecture

## Shape

```
browser --HTTPS--> server (one container) --HTTPS--> Proxmox, Paperless, ...
                     |  SQLite, encrypted credentials
                     +--HTTPS, pinned--> let-there-be-agent
                                         in each app VM: Docker, data, bridges
                                         on the gateway: NGINX, certificates
                                         on the VPN: WireGuard, OpenVPN
```

- The browser talks only to the server. It never gets a service's address with a credential, and never calls a service itself.
- Installing and running apps is described in `docs/PROVISIONING.md`. The engine is part of the server; its steps are tasks in the database.
- One process, one container, one SQLite file. No Redis, no queue, no microservices.
- The only second program is `let-there-be-agent` (`docs/AGENT.md`), because Docker should not be opened to the network, and plain NGINX, WireGuard and OpenVPN have no management API.
- Beside NGINX the agent calls `lego` (MIT, 5.10.3), which speaks with certificate authorities and about 250 DNS providers. It is fetched from its maker with a pinned checksum and is not part of what we distribute. Its tests run against Let's Encrypt's `pebble` (MPL 2.0), only in the test image.
- Everything that can exist more than once (services, categories, widgets, alerts, rights, settings pages, search sources) is registered through one registry per kind. The core never names a service. A lint rule fails when a connector's ID appears outside its own folders, tests and the catalogue.

## Versions

Checked together on 28.12.2026: they install on Node 26.15.1, TypeScript compiles and ESLint runs with typed rules. The later additions (pdfjs-dist, sharp, ssh2, openid-client, nodemailer, dnd-kit, yaml, culori, the MCP SDK) were installed and loaded on the same Node version in a second test. A full build of the app was not part of either check. Use exactly these. If one no longer installs, take the nearest patch release and note it in `docs/STATUS.md`.

| Part | Version |
|---|---|
| Node.js | 26.15.1 (LTS) |
| pnpm | 12.31.0 |
| Go (agent only, inside Docker) | 1.27.5 |
| typescript | **6.0.3** |
| react, react-dom | 19.3.1 |
| vite / @vitejs/plugin-react | 8.4.6 / 6.4.0 |
| @base-ui/react | 1.10.0 |
| @tanstack/react-router, react-query, react-table, react-virtual | 1.172.1, 5.109.0, 9.3.8, 3.15.4 |
| react-hook-form | 7.94.0 |
| zod | 4.6.7 |
| i18next / react-i18next | 27.2.17 / 18.0.5 |
| uplot | 1.6.32 |
| codemirror / @codemirror/legacy-modes | 6.0.2 / 6.5.5 |
| @codemirror/state, view, language, lint, @lezer/highlight (the parts CodeMirror consists of, imported directly for theme, languages and error marks) | 6.7.6, 6.44.5, 6.13.1, 6.9.8, 1.2.5 |
| marked (reads the answers of models. Only its lexer: we draw the parts ourselves and never take HTML from it. Instead of react-markdown, which has no tables without a package that was last released in February 2025; no dependencies, MIT; 18.4.5 was only hours old) | 18.4.4 |
| pixelarticons | 2.4.2 |
| @dnd-kit/react, @dnd-kit/dom and @dnd-kit/collision (parts it is built on, imported to leave out its English announcements and to decide when two things change places) | 0.5.4 |
| pdfjs-dist | 6.5.438 |
| @fontsource-variable/oswald, mona-sans, jetbrains-mono | 6.0.1 |
| @fontsource-variable/archivo-narrow, inter, source-sans-3; antonio, atkinson-hyperlegible-next (to choose from, `docs/CUSTOMISING.md`; OFL) | 6.0.1; 6.0.0 |
| @simplewebauthn/browser, server | 14.2.0, 14.2.1 |
| @novnc/novnc / @xterm/xterm | 1.7.0 / 6.0.0 |
| fastify | 5.12.10 |
| @fastify/static, rate-limit, websocket | 11.0.0, 11.3.1, 11.3.8 |
| better-sqlite3 / drizzle-orm / drizzle-kit | 13.2.0 / 0.45.4 / 0.31.11 |
| argon2 / otpauth | 0.45.3 / 9.6.0 |
| qr (the QR code for authenticator apps: no dependencies, MIT; 0.7.3 was only hours old) | 0.7.2 |
| openid-client / nodemailer | 6.9.1 / 11.4.1 |
| sharp | 0.35.6 |
| culori (only in tests: it checks our own colour sums in `art/colour.ts`, because it would be 7 KB of the first page) | 4.0.2 |
| yaml | 2.9.1 |
| ssh2 (setting up new VMs) | **1.17.0** |
| @modelcontextprotocol/sdk | 1.32.3 |
| undici / fast-xml-parser / pino | 8.14.1 / 5.12.2 / 10.4.0 |
| vitest / @playwright/test / @axe-core/playwright / msw | 5.1.2 / 1.66.1 / 4.14.1 / 3.0.13 |
| eslint / typescript-eslint / prettier | 10.17.0 / 8.77.0 / 3.10.3 |
| stylelint / stylelint-config-standard / stylelint-declaration-strict-value | 18.3.0 / 41.1.0 / 1.13.0 |

Added in phase 1, for building and checking only: `@eslint/js` 10.0.1 and `globals` 17.15.1 (ESLint's own rule set and names), `eslint-plugin-react-hooks` 7.1.1 (wrong use of hooks), `@types/react` 19.3.4, `@types/react-dom` 19.3.0, `@types/node` 26.2.0, `@types/culori` 4.0.1. Added in phase 2, for checking only: `@types/better-sqlite3` 9.6.0. Added in phase 3, for checking only: `@types/ws` 8.18.2 (October 2026, MIT), and `ws` 8.23.4 for the pretended consoles of the fake Proxmox, the same that `@fastify/websocket` brings. `@fastify/helmet` was left out: `docs/SECURITY.md` section 9 lists every header word for word, and that is one short file (`http/headers.ts`). `eslint-plugin-jsx-a11y` was left out: its last release is from October 2024, and axe tests the real page.

Known traps:

- **Do not use TypeScript 7.** typescript-eslint 8.77 refuses to run with it.
- Node 26 has no `corepack`. pnpm is installed with npm, as `scripts/setup.sh` does.
- pnpm blocks install scripts. Allow them for `argon2` and `better-sqlite3` (and `esbuild` if drizzle-kit asks), in `pnpm-workspace.yaml`. Allow nothing else without asking. `esbuild` is denied until something needs it.
- `openapi-typescript` does not accept TypeScript 6 as a peer. Run it with `pnpm dlx openapi-typescript@7.13.0` when types are generated, and commit the result. Do not add it as a dependency.
- `ssh2` 2.0.0 appeared on 18.12.2026 and its npm package is built differently from all earlier ones. Stay on 1.17.0 until a later release has settled and you have read what changed.
- Some packages ship instructions for coding assistants, and pnpm asks to approve them as "skills". They are denied in `pnpm-workspace.yaml`.
- No Tailwind and no component kit such as shadcn/ui. Styling is CSS Modules plus tokens.

## Folders

```
apps/
  web/src/
    app/            router, providers, shell (rail, list panel, stage, status bar)
    ui/             components from DESIGN.md section 7, nothing service-specific
    styles/         tokens.css, base.css, fonts.css
    i18n/           en.ts, de.ts (typed, same keys, checked by the compiler)
    pages/          home, apps, alerts, activity, settings, sign-in, setup
    widgets/        Home widgets of the app itself
    services/<id>/  pages of one service, its logo.svg
  server/src/
    http/           routes, sessions, errors, security headers
    core/           connections, vault, users, rights, zones, scheduler, events, engine,
                    activity, alerts, preferences, catalogue, backup
    connectors/<id>/  one folder per service
    db/             schema, migrations
packages/shared/src/  zod schemas and types used by both sides, brand.ts
packages/catalogue/   one JSON file and logo per app (docs/CATALOGUE.md)
agent/              Go program, systemd unit, installer
fakes/<id>/         fake services for development and tests
deploy/             Dockerfile, compose.yaml, install.sh, update.sh, the command let-there-be, systemd units
scripts/            setup, checks, artwork/
docs/  reference/
```

Boundaries, enforced with ESLint import rules: `ui` imports nothing from `pages` or `services`. One service never imports another. `connectors` never import from `http`. `web` and `server` meet only in `packages/shared`.

`packages/shared/src/brand.ts` holds the product name in both spellings. All fixed names are in `docs/NAMING.md`. Tables and API paths carry no name.

## Server API

- Prefix `/api`. JSON. Every request and response has a zod schema in `packages/shared`. The server validates both directions; a response that does not match is an error in development and a logged warning in production.
- Resource paths: `/api/apps`, `/api/apps/:id/reads/:read`, `/api/apps/:id/actions/:action` (`docs/CONNECTORS.md`).
- Every route declares the right it needs. A route without one does not compile (`docs/SECURITY.md` section 4).
- Every write needs a header `X-Requested-With: let-there-be` and an `Origin` that matches the app's own address.
- An admin who looks through somebody else's eyes sends `X-View-As: role:<id>` or `person:<id>`. The server then answers with their rights and refuses every change.
- Errors have one shape:

```ts
type ApiError = {
  code: 'unreachable' | 'refused' | 'credential_rejected' | 'forbidden' | 'certificate_changed' | 'certificate_unknown'
      | 'not_found' | 'conflict' | 'invalid' | 'timeout' | 'unsupported_version' | 'internal'
      | 'signed_out' | 'wrong' | 'too_many'   // sign-in: 'wrong' never says what was wrong
  connectionId?: string
  permission?: string      // for 'forbidden', in the service's words
  detail?: string          // the service's own message, cleaned of credentials
  retryAfterMs?: number
}
```

The browser turns `code` into text. The server never sends finished sentences.

## Live data

- The server polls services, not the browser. Each connector sets its intervals. Defaults: 10 seconds for status while a browser is connected, 60 seconds otherwise.
- `GET /api/events` is one Server-Sent Events stream per browser tab (`http/routes/live.ts`, `apps/web/src/server/live.ts`). It never sends the news, only the paths to ask again. Whoever publishes says who may know, and that is asked for each person at the moment of sending. A page asks for its data first and listens a moment later, so a new stream begins with what changed in the last half minute. The answer to the new question then goes through the same rights as always. TanStack Query refetches what is on the page.
- `GET /api/chats/<id>/live` is a second kind of stream, only while an answer is being written: the news itself, for the one person whose chat it is (`http/stream.ts` holds what both have in common).
- The stream shows a sign of life every 20 seconds. A page that hears nothing for 40 comes back by itself, asks everything again, and says after 3 seconds that the server is gone. A page hidden for a minute lets go of its stream, because browsers allow only six connections to one server.
- A page that nobody has touched for a minute says so (`x-idle`). Its questions do not keep a session alive.
- After a failure: retry after 5, 10, 20, 40, then every 60 seconds, each with up to 20% random extra. One slow service never delays another.
- Timeouts: 5 seconds to connect, 15 seconds for an answer, none for streams, which end after 60 seconds of silence unless the service file says otherwise.
- Long jobs (backup, model download, document processing) are tasks (`core/tasks.ts`): steps that can be begun again and taken back, written down one by one. After a restart the server goes on with the step it was at. A step that was interrupted five times in a row counts as failed. Two tasks with the same lock wait for each other. A failure raises an alert, until somebody tries again or takes it back.
- What happens by plan is a job (`core/schedule.ts`): again after a while, or once a day by the clock of `TZ`. A missed day is made up for at the next start. Three failures in a row raise an alert.
- An alert belongs to a cause. As long as the cause lasts there is one, and it ends with it. People mute causes for themselves, not for others.

## Database

SQLite in WAL mode, foreign keys on. Times are UTC in ISO 8601. IDs are UUIDv7.

| Table | Holds |
|---|---|
| `users` | name, display name, password hash (empty for SSO only), state, language |
| `groups`, `group_members` | |
| `roles`, `grants` | role or group or person, app, area, action, optional object, `allow` or `never` |
| `invitations` | hashed token, role, groups, expiry, used by |
| `identity_providers`, `identities` | OpenID Connect settings, link between a person and the provider's subject |
| `passkeys`, `totp_secrets`, `recovery_codes` | second factors. Codes hashed, secrets encrypted |
| `sessions` | hashed token, user, stage (code or second factor still missing, or full), method (with single sign-on: whether a second factor was asked for), created, last used, last proof, device, address, zone |
| `settings` | one JSON document per area for the whole installation, for example the networks |
| `attempts` | wrong sign-ins, counted per account and address, keys hashed. A day |
| `preferences` | person, JSON document with only what differs from the default, the document before the last change, schema version. What everybody begins with, and what is fixed, is in `settings` under `defaults` |
| `uploads` | icons and backgrounds: ID, which is also the name of the file in `/data/uploads`, owner (empty: gone, but still everyone's default), kind, size, time |
| `connections` | connector ID, name, icon, category, base address, pinned certificate fingerprint, account mode (shared or per person), settings |
| `agents` | address, pinned certificate, hashed token, modules |
| `credentials` | connection, person (empty if shared), field name, sealed value (nonce, tag and ciphertext in one), changed. Never leaves the server |
| `status_samples` | connection, time, status, response time. 30 days |
| `metric_samples` | connection, object, metric, time, value. Only where the service has no history of its own. 7 days |
| `hosts` | Proxmox host or cluster, or Docker host: connection, node facts, reserve |
| `guests` | VMs this app made: host, VM number, trust group, agent, address |
| `installations` | app, recipe version, guest, state, answers, links to connection, site, certificate |
| `libraries` | shared data folders and which app may use them how |
| `backups`, `backup_tests` | for apps (this app's own backups are only files): what, where, when, size, result, last proven restore |
| `tasks`, `task_steps`, `task_log` | running and finished jobs, each step with state, times and what it gave back, for example the service's own ID. Up to 2000 lines of log each. Finished ones 90 days |
| `jobs` | when what happens daily last worked |
| `alerts`, `alert_mutes` | see `docs/SCREENS.md` section 7. Past ones 90 days. Mutes per person and cause |
| `activity` | append-only, triggers block update; deletion only by the retention job (D43) |
| `chats`, `chat_messages` | Chats with a model in Ollama and with the helper, with what it looked up and proposed (`steps`). Hermes keeps its own |

A backup is a folder in `LET_THERE_BE_BACKUP_DIR`, named by its time: `let-there-be.db` (made with SQLite's backup function while the app runs), `uploads/`, and `backup.json` with version, reason and a SHA-256 of every file. It is written under a name that begins with `.partial-`, read again and compared, then renamed, so half a backup never looks like one (`core/backup.ts`).

A restore has two parts (`core/restore.ts`). `prepareRestore` builds everything in `/data/restoring` beside the running app: it compares the files, brings the database up to this version, checks that the master key fits, ends all sessions, marks tasks that were running as failed, and writes the file `ready` last. `finishRestore` runs at every start before the database is opened and exchanges the files. Each of its steps can be repeated, so a power cut in between does no harm.

Commands of the image: `backup`, `backups`, `restore <ID|latest>`, `new-key` (both with the server stopped), `reset-access`. On the machine they are called with `let-there-be <command>`.

Migrations run at start, after an automatic backup of the file. A failed migration stops the start with a clear message and leaves the backup.

## Deployment

- Runs on its own VM (D49). `deploy/install.sh` prepares a fresh Debian 13: Docker, Compose and cosign from Debian itself, folder `/srv/let-there-be`, master key, `compose.yaml`, start, then prints address and setup code. Running it again is safe.
- In `/srv/let-there-be`: `settings.env` (what a person may change), `image` (which image runs, written only by install and update), `master.key`, `data/`, `backup/`, `request/` (the only three folders the container can write), `updates/` (the container can only read it), `previous/` (files of the version before). The files of `deploy/` come out of the image, so one signature covers everything.
- The command `let-there-be` on that machine does everything a person needs there: start, stop, status, logs, update, backup, backups, restore, reset-access, new-key. It stops the app where that is necessary and starts it again whatever happens.
- Updates (D35, D69): once a day, unless switched off, the app asks the repository for a newer release (`core/updates.ts`) and an alert tells admins. Only an owner can press "Update". `deploy/update.sh` checks who signed the image, makes a backup, starts the new version and waits until it is healthy. If it does not come up, the version from before starts again; if that one refuses the data, it restores the backup first. The button in the app writes a version number into `request/`, and a systemd path unit picks it up, so the container never gets control over Docker. The script believes nothing in there that does not look exactly like a newer version, and writes only into folders that the container cannot write to.
- Releases are signed with cosign by GitHub's own identity for the workflow `release.yml` and its tag. There is no signing key that somebody could lose or steal. An image given with `--image` at the console is not checked: whoever is root there decides.
- One image, built in stages, `node:26-trixie-slim`, runs as user 10001 with a read-only file system, `cap_drop: ALL`, `no-new-privileges`. No npm, no tests in it.
- `network_mode: host`. With a published port, Docker passes on some visitors (over IPv6, or from the machine itself) under the address of its own bridge, and they would count as Home. If somebody uses a bridge anyway, that address counts as Internet and the log says so (`http/bridge.ts`).
- It never mounts the Docker socket.
- The server speaks HTTPS itself on port 8443. With no certificate in `/data/tls` (`certificate.pem`, `key.pem`) it creates a self-signed one there with `openssl`, which our image installs because `node:26-trixie-slim` does not have it. Normal use goes through NGINX on the owner's domain. Port 8443 stays reachable in the home network as the emergency entrance when NGINX is broken, because this app manages NGINX and must not depend on it to repair it.
- Configuration by environment: `LET_THERE_BE_ORIGIN` (the normal address, for example `https://home.example.ch`), `LET_THERE_BE_TRUSTED_PROXY` (NGINX's address; forwarded headers from anyone else are ignored), `LET_THERE_BE_MASTER_KEY_FILE`, `LET_THERE_BE_BACKUP_DIR`, `TZ`. The server refuses to start with an unknown or invalid value and says which one.
- `GET /healthz` returns 200 when the database answers. It says nothing else.
- Logs: JSON to standard output through pino, with a list of redacted fields and a test that proves the redaction.

## Performance limits

Checked in CI and at the end of each phase:

- First load at most 250 KB of JavaScript, compressed. Measured by `scripts/speed.mjs`, without what the first page loads once it stands, like the chart on Home. All pages but Home, the second language and dragging come in files of their own; `loadPages` fetches the pages in the background after a second, so that changing the page never waits. Each service's pages are their own bundle. noVNC, CodeMirror, xterm, pdf.js and uPlot load only on the pages that use them.
- Home shows real data within 2 seconds in the home network with 12 connections, and works with 100.
- Lists with 5,000 rows scroll without dropped frames.
- Server memory below 300 MB with 12 connections.

## Open source (D06)

Write as if every line were public today: `docs/OPEN-SOURCE.md`.

# Decisions

The only place where decisions are recorded. Other files point here by number. `docs/OWNER-WORDS.md` holds the owner's own sentences and where each is dealt with.

- **DECIDED**: the owner said so. Do not reopen.
- **OURS**: the owner said "figure it out" or left it to us. The reason is given. Build with it. Change it only for a better reason, and note that.
- **PICK**: a recommendation the owner has seen but not confirmed. Build with it.
- **OPEN**: no sensible default. Ask before the phase named beside it.

## The product

| No. | Decision | Status |
|---|---|---|
| D01 | The name is **Let There Be**, `let-there-be` in code, references and the repository, the same everywhere (`docs/NAMING.md`) | DECIDED |
| D02 | A standalone product: one central place that connects to **and** installs and runs self-hosted services. Add a Proxmox host, and it creates and manages VMs, containers and their data "all on its own" (`docs/PROVISIONING.md`) | DECIDED |
| D03 | The owner has no homelab yet. All services are new installs. Assume nothing exists: no certificates, no DNS, no network zones, no VPN, no backup | DECIDED |
| D04 | One owner today, "but let's assume millions down the line". Read as: many separate installations, not one service for millions | DECIDED, reading OURS |
| D05 | Each installation is built and tested for 500 accounts, 100 apps and 20 hosts. SQLite is enough for that and keeps installing simple | OURS |
| D06 | It must be modular, extensible, clean, easy to change. "Completely open source" | DECIDED |
| D07 | Licence: **MIT**. Everything included must allow that: MIT, MIT-0, BSD, ISC, Apache-2.0, CC0, OFL (fonts). No GPL, AGPL or "non-commercial" code, no pictures without a clear licence. The three exceptions are in `docs/OPEN-SOURCE.md`. Apps that Let There Be installs keep their own licences and are not part of it | DECIDED |
| D08 | Everything from the long list of services comes in, bit by bit, each in stages with a visible list of what is missing (`docs/CATALOGUE.md`) | DECIDED |
| D09 | Full functionality everywhere. No skipping corners. Deadline: none, "I don't mind it taking ages as long as it's as perfect as I need it to be" | DECIDED |
| D10 | Tools: "don't care, make it good and performant and beautiful". So TypeScript, React, Node.js, SQLite, and Go for the agent: widely known, fast enough, one language for both sides of the app | OURS |

## Look and feel

| No. | Decision | Status |
|---|---|---|
| D11 | UX and UI come first. "I need this to feel good to use and I will not compromise on that" (`docs/UX.md`) | DECIDED |
| D12 | "As immeasurably close to Hermes as you can get" (`DESIGN.md`). It must not look vibecoded | DECIDED |
| D13 | Dark only. Violet accent on navy as in the screenshots | DECIDED |
| D14 | Background art like theirs, but our own. The licence of the Hermes pictures is unclear (`reference/hermes/SOURCE.md`) | DECIDED |
| D15 | Pixel icons like Hermes, "maybe". So Pixelarticons, the set Hermes uses | DECIDED |
| D16 | Everything can be adjusted without being overwhelming (`docs/CUSTOMISING.md`). Per person, with defaults | DECIDED |
| D17 | People can upload backgrounds | DECIDED |
| D18 | Home: "just do something good looking". So: state as the title, problems, favourite apps, server load, what is running | OURS |
| D19 | One search across all apps, and keyboard shortcuts | DECIDED |
| D20 | A wizard at the first start for the first account and the first app, and a tour on the screen that can be skipped (`docs/FIRST-RUN.md`) | DECIDED |
| D21 | No phone use yet | DECIDED |
| D22 | English and German. English is the default for new people. German with "du" and Swiss spelling, "no weird text that doesn't translate well" | DECIDED |

## Apps

| No. | Decision | Status |
|---|---|---|
| D23 | A place to add apps. They appear in the sidebar, and their settings are made here with the same look and words | DECIDED |
| D24 | Connect existing apps and install new ones, both from the start | DECIDED |
| D25 | Apps are not searched for in the network automatically | DECIDED |
| D26 | An app without a usable API gets one from us: a bridge in the agent (`docs/CONNECTORS.md`). Where that cannot be done well, the app says so and embeds or links the original | DECIDED, way OURS |
| D27 | Add-ons by others are possible, only after an administrator approves each. Description files, no code, because code from strangers would get control of the whole lab | DECIDED, way OURS |
| D28 | NGINX is plain NGINX, managed from here, in a container, a VM or on a host. Handwritten files are never rewritten by the app itself | DECIDED, way OURS |
| D29 | OpenVPN, WireGuard and Tailscale | DECIDED |
| D30 | VM consoles | DECIDED |
| D31 | One Proxmox host now, maybe a cluster later | DECIDED |
| D32 | Hermes runs all the time. A chat page and a helper that knows the page you are on. It may control the lab: it proposes, a person confirms (`docs/HELPER.md`) | DECIDED, way OURS |
| D33 | Order: Proxmox and installing, NGINX, Paperless-ngx, Ollama and Hermes, Jellyfin, Nextcloud, VPN, then the catalogue. "All of it, yes, make it good" | DECIDED |
| D34 | App updates: "tell me" by default, by itself at night if switched on per app, always with a backup and a way back | OURS |
| D35 | Updates of Let There Be: it tells you, you press, it makes a backup first | DECIDED |

## Safety

| No. | Decision | Status |
|---|---|---|
| D36 | Own users and rights, "the whole kaboodle". Roles: owner, admin, member, guest, own roles, plus rights per app, area, action and single object | DECIDED, roles OURS |
| D37 | Second factor, "all of it": passkeys, authenticator apps, recovery codes. Required for owner and admins, and for everyone from the internet | DECIDED, duty OURS |
| D38 | Single sign-on into this app with OpenID Connect | DECIDED |
| D39 | Own account per person or a shared one, by a setting per app. Default: own account where the app has users | DECIDED, default OURS |
| D40 | This app as sign-in for the other apps: "maybe". Not before `v1.0.0`. Until then a provider such as Pocket ID can be installed from the catalogue and connected | OURS |
| D41 | Reachable from home, VPN and internet, all configurable. Internet is off until switched on | DECIDED, default OURS |
| D42 | From the internet, dangerous actions, administration and consoles are off and can be switched on. Reason: a stolen session from outside must not be able to delete a lab | OURS |
| D43 | Every action is logged and kept for one year | DECIDED, time OURS |
| D44 | Risky actions ask first (`docs/SECURITY.md` section 7) | DECIDED |
| D45 | Alerts in the app first, phone later | DECIDED |
| D46 | People outside the home, such as friends with Jellyfin: possible, off by default | DECIDED |
| D47 | What annoys most and must never happen: left to us, see `docs/UX.md` section 6 | OURS |

## How it is built

| No. | Decision | Status |
|---|---|---|
| D48 | The build machine is its own VM with Debian 13, separate from the owner's computer. It reaches the lab network | DECIDED |
| D49 | Let There Be runs in its own small VM with Docker, Debian 13 | DECIDED |
| D50 | Everything is a test environment during development | DECIDED |
| D51 | There is a test machine with a completely fresh Proxmox. Everything on it may be created, changed and wiped. Nothing else in the network may be touched | DECIDED |
| D52 | Claude Code stops once for the owner's approval, after the clickable design of the main screens (end of phase 1). Otherwise only if it has a question. If it is sure, it goes ahead | DECIDED, the one stop is a PICK |
| D53 | The first run has the reference images or asks for them | DECIDED |
| D54 | The setup script may be changed. "I just want it to work" | DECIDED |
| D55 | The repository is `https://github.com/santiagotoro2023/let-there-be`. It is **public**, on purpose. Push finished work there. What must never be in it: `docs/OPEN-SOURCE.md` | DECIDED |

## Still open

| No. | Question | Until answered | Needed for |
|---|---|---|---|
| O2 | CPU, memory, disks and GPU of the test machine ("that we will see, it should be enough"; 29.12.2026: the hypervisor has 64 GB of memory) | Read them from the Proxmox host first, before planning any test, and write them into `docs/STATUS.md`. Plan tests to fit: with less than 32 GB memory one large app at a time, without a GPU only small models | phase 3 |
| O3 | Which domain, at which DNS provider? (The owner has a domain) | Everything is built and tested with names under `.test` and a test certificate authority | phase 4, real certificates |
| O4 | How does the internet connection at home look: own public address, or shared by the provider (CGNAT)? | The app tests it itself and explains the result | phase 9 |

## Added during the build

New decisions from D56 on, with date, status and reason.

| No. | Decision | Status |
|---|---|---|
| D56 | 29.12.2026: Page widths follow the Hermes source and the screenshots: the column grows at 1440 and 1760px, and settings pages are narrower. `DESIGN.md` said 1920 and 2560px. Reason: D12 | OURS |
| D57 | 29.12.2026: The recipe of AdGuard Home comes in phase 5, its pages stay in phase 11. Reason: the wizard offers it as internal DNS, and the first app needs a name | OURS |
| D58 | 29.12.2026: Commits, tags and pull requests show only `santiagotoro2023` with GitHub's private address. No co-author line, no session link, no mention of a tool. The first commit, public before this was said, stays as it is | DECIDED |
| D59 | 29.12.2026: Added to D07: the Unlicense is allowed (public domain, like CC0). Four build tools are allowed by name, unchanged and never shipped: lightningcss and its binaries (MPL-2.0), argparse (PSF-2.0), caniuse-lite (CC-BY-4.0) | DECIDED |
| D60 | 29.12.2026: The logo is a hand that gives the light, after the gesture in Michelangelo's *Creation of Adam*, drawn by us, with a simpler version for small sizes. It replaces the gap of light. This lifts the rule against a hand of God in `DESIGN.md` | DECIDED |
| D61 | 29.12.2026: Libraries (films, series, music, photos) can be opened as a network folder on a computer at home. Phase 5. Only in the home network and VPN, each person with their own sign-in, off until somebody switches it on | DECIDED, the limits are OURS |
| D62 | 29.12.2026: Torrents: an app that downloads them can be installed beside Jellyfin, and the two can be connected so that a finished film appears by itself. Phase 7. It is qBittorrent. Reasons: official image, documented API, maintained | DECIDED, qBittorrent is OURS |
| D63 | 29.12.2026: The design of phase 1 is approved | DECIDED |
| D64 | 29.12.2026: People can request films, series and music. Approved requests can be downloaded automatically, or a release is chosen by hand. All of it adjustable. Phase 7. The page for requests is our own; Radarr, Sonarr, Lidarr and Prowlarr do the finding and sorting. Reasons: our people and rights, one page for all three kinds, and nothing rebuilt that exists. We bring no sources | DECIDED, how is OURS |
| D65 | 29.12.2026: Every app shows its own logo, redrawn in our pixel style in one colour, instead of its first letter. It replaces the rule to show the projects' original files | DECIDED, one colour and 16 × 16 pixels are OURS |
| D66 | 29.12.2026: Signing out is always in reach: the person's name at the foot of the sidebar opens a menu with "Your account" and "Sign out" | DECIDED, the place is OURS |
| D67 | 29.12.2026: The apps form one ecosystem that is used from Let There Be: downloads, Jellyfin, RomM, the local model, the budget and Paperless-ngx work together. Each connector says what it gives and takes, the core connects them. Games can be requested like films. `docs/TOGETHER.md` | DECIDED, the way it is built is OURS |
| D68 | 29.12.2026: Both budget apps are supported, Actual Budget and Firefly III. Both are full connectors in phase 8 and give and take the same kind, `payments`. `docs/services/actual.md`, `docs/services/firefly.md` | DECIDED, what happens with both at once is OURS |
| D69 | 29.12.2026: Let There Be asks github.com once a day whether there is a newer version. On from the start, because otherwise it could not tell anybody (D35), with a switch beside the sentence that says what GitHub learns. Releases are signed by GitHub's identity for our workflow (cosign), so nobody has to keep a signing key | OURS |
| D70 | 29.12.2026: A new app is installed on a chosen hypervisor, in a VM there, never on the server Let There Be runs on. With several hosts the install sheet shows "Runs on" at once, not under "Advanced", with the host that has the most room proposed. Apps of one trust group may share a VM (`docs/PROVISIONING.md` section 4). A Docker host without Proxmox is the one case where apps share a machine, and the sheet says so | DECIDED, sharing a VM and the proposal are OURS |
| D71 | 29.12.2026: Everything installed runs as lean as it can: a container where that is enough, a VM of its own only where the service needs one, and no VM bigger than what runs in it. The hypervisor has 64 GB. How: `docs/PROVISIONING.md` section 4, "Lean" | DECIDED, the way is OURS |
| D72 | 29.12.2026: Order of the first apps: Ollama, whose instance and model for the helper are chosen in the settings; then Proxmox, with a guide like the first one and suggested first in Add app, because the other apps are easy once it is there; then WireGuard and NGINX; then the rest. Each fully integrated. `docs/PHASES.md`, `docs/HELPER.md`, `docs/SCREENS.md` section 6 | DECIDED, the form is OURS |
| D73 | 29.12.2026: Everything that can be configured in an app can be configured in Let There Be, in the same style everywhere. Nothing is left out for Ollama, Proxmox, WireGuard and NGINX; later the same for every app. How it is made sure: `docs/CONNECTORS.md`, "Settings: nothing left out" | DECIDED, the check is OURS |
| D74 | 30.12.2026: A graphics card in the Proxmox host can be given to Ollama, so that larger models run: when it is installed, and at any time later. How: `docs/PROVISIONING.md` section 4, "GPU" | DECIDED, the way is OURS |
| D75 | 30.12.2026: Faster to what matters. Tests stay, also against the real services; the whole browser suite runs once per finished feature instead of after every step, and pictures are taken of new pages only. WireGuard and NGINX come before what is left of Proxmox: ordering certificates (ACME), two hosts, the coverage list. Those stay open in `docs/STATUS.md` | DECIDED, what waits is OURS |
| D76 | 30.12.2026: Ollama, NGINX, WireGuard and OpenVPN are all installed by Let There Be on the connected Proxmox, and looked after from here. The order: WireGuard (works), Ollama, NGINX, OpenVPN, then the other apps. OpenVPN moves up from phase 9 | DECIDED, the order is OURS |
| D77 | 30.12.2026: OpenVPN waits. NGINX comes first, with its certificates, pushed and in the running app so that the owner can test it. After that installing the other apps goes on; OpenVPN keeps its place in phase 9. Changes D76 | DECIDED, what follows NGINX is OURS |
| D78 | 30.12.2026: Finished features are published as versions on GitHub, so that the owner updates their own installation with the button. This is the yes for the first release. The instance on the development machine is for development only. One line in the shell of a Proxmox host installs it (`docs/SETUP.md`), and an update brings the database up to date by itself. Each version has its words in `CHANGELOG.md`; versions stay below 1.0 until phase 10 is done | DECIDED, how versions are counted is OURS |
| D79 | 30.12.2026: After an update of Let There Be, the agents on the machines that it made are renewed by themselves, through Proxmox. An agent that somebody installed by hand cannot be reached that way: the app says so and shows the line to run | DECIDED, the way is OURS |
| D80 | 30.12.2026: A release does not repeat tests that have already passed. If only `install-on-proxmox.sh`, words, the version or `release.yml` differ from the last release, it leaves the suite out, and only what has changed is tried. As soon as anything else differs, everything runs | DECIDED, the rule is OURS |
| D81 | 30.12.2026: Whoever sets something up names the machine, which is also its hostname: in the installer and in every guide. There is a proposal. The installer also asks for the storage if there are several, and for the bridge | DECIDED |
| D82 | 30.12.2026: Trying the helper can be stopped, and stops by itself a few seconds after nobody looks at it any more. Chats go on as before: their answer is still wanted. "Think first" stands beside the model, and is off when a model is chosen for the helper, because without a graphics card it makes seconds into minutes | DECIDED, the rest is OURS |
| D83 | 30.12.2026: The app brings its own list of models, by what they need, with what speaks for and against each. Only models that can use tools are in it. What it says about speed was measured by us or stands on the page of the model | DECIDED, the choice is OURS |
| D84 | 30.12.2026: NGINX also forwards ports, TCP and UDP, to a machine at home. Where a port of remote access is opened that way, the app says what that means and points to the VPN | DECIDED, the warning is OURS |

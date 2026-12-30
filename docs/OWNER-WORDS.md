# What the owner said

Every requirement from the owner's messages of 28.12.2026, in their words or close to them, and where it is dealt with. **Check your work against this list at the end of every phase** (`docs/PHASES.md`). "Remember to not forget a single thing I said."

State: `open`, `part` (say what is missing), `done` (say how it was checked), `later` (only if the owner agreed). Never delete a line. A newer sentence that changes an older one is noted in the older line.

## The idea

| No. | What they said | Where | State |
|---|---|---|---|
| W01 | "I love hosting my own services but I hate having to go to a billion places to find it all" | `PRODUCT.md` | open |
| W02 | One central web UI that can be expanded to include any web application | `docs/CONNECTORS.md`, `docs/CATALOGUE.md` | part: any web app can be connected by its address and stands in the sidebar, 102 known ones with logo. Pages of our own come app by app, Ollama first |
| W03 | "Do all the things I can do in the web apps' UI, just in my own uniform UI and style" | Coverage in `docs/CONNECTORS.md` | open |
| W04 | Services run in their own containers or VMs, not inside this app | `docs/PROVISIONING.md` | open |
| W05 | Ollama, Hermes, Paperless, NGINX, Proxmox, Nextcloud, Jellyfin, a VPN server "and everything" | `docs/services/` | open |
| W06 | The list is "wildly incomplete", more will be suggested. All services from the long list come in "bit by bit" | `docs/CATALOGUE.md` | open |
| W07 | "I don't have a homelab yet. I want this to work so I can get the homelab going" | `docs/FIRST-RUN.md`, `docs/PROVISIONING.md` | part: the wizard is designed for somebody with nothing. Installing for real comes in phase 5 |
| W08 | "A standalone application for central integration of everything I could possibly want, ever" | `PRODUCT.md` | open |
| W09 | "One can add Proxmox hosts and it spins up and manages containers and data and VMs all on its own" | `docs/PROVISIONING.md` | open |
| W10 | "Just me, but let's assume millions down the line" | D04, D05 | open |

## Quality

| No. | What they said | Where | State |
|---|---|---|---|
| W11 | "I do NOT want this to look vibecoded" | `DESIGN.md` section 2, `let-there-be-check` | done for phase 1: list of banned looks checked on every page, `/impeccable critique` on the four main ones |
| W12 | No half-assed project, "do not take any shortcuts in the slightest" | `CLAUDE.md` | part: holds for phases 1 and 2, checked again after each phase |
| W13 | "It needs to be perfect from the start, extensive, well designed, modular, not a headache to modify" | `docs/ARCHITECTURE.md`, `docs/CONNECTORS.md` | open |
| W14 | "UX and UI need to be forefront. I need this to feel good to use and I will not compromise on that" | `docs/UX.md` | done for phases 1 and 2: walks with numbers in `docs/STATUS.md`, everything they found is fixed |
| W15 | "I will not tolerate terrible UI or UX or colours or padding or anything" | `DESIGN.md`, twin test in phase 1 | done for phases 1 and 2: twin test within 2px, every new page seen in both languages |
| W16 | "Intuitive and beautiful, powerful and easy to use, but also allows for enough depth" | `docs/UX.md` sections 1 and 2 | part: designed, the walks show it. Depth comes with each service |
| W17 | "Good and performant and beautiful and intuitive" | Speed limits in `docs/UX.md`, limits in `docs/ARCHITECTURE.md` | done for phase 2: measured on the real app, `scripts/speed.mjs`, checked on GitHub at every push |
| W18 | "I don't mind it taking ages as long as it's as perfect as I need it to be" | D09 | open |
| W19 | "Full functionality everywhere, no skipping corners" | Coverage | open |
| W20 | Stages with a visible list of what is still missing: yes | Coverage | part: `docs/coverage/security.md` is the first list. Lists of the apps start with Ollama |

## Look

| No. | What they said | Where | State |
|---|---|---|---|
| W21 | "I like the design of the new Hermes agent UI, the blue tones, it looks quite clean" | `DESIGN.md` | done: tokens and measures from the Hermes source |
| W22 | "As immeasurably close to Hermes as you can get" | `DESIGN.md`, `reference/hermes/`, twin test | done: `node scripts/twins.mjs`, all six screens within 2px. The logo differs on purpose (W76) |
| W23 | Accent like the screenshots | `DESIGN.md` section 3 | done: eight accents and an own one, contrast tested |
| W24 | Background art like theirs, "our own, make it look good like the inspo" | `DESIGN.md` section 9 | part: nine own pictures. A rose window under CC0 is still missing |
| W25 | Dark only | D13 | done |
| W26 | Pixel style icons like Hermes, maybe | `DESIGN.md` section 8 | done: Pixelarticons |
| W27 | "A central theme and vibe and buttons and text, to make it all be nice and central" | `DESIGN.md`, `docs/COPY.md` | done for phases 1 and 2: all pages are built from `apps/web/src/ui/` |
| W28 | Home page: "just do something good looking" | `docs/SCREENS.md` section 3, `docs/CUSTOMISING.md` section 4 | done: Home, seen with everything well, two problems, first day and while arranging |

## Name and words

| No. | What they said | Where | State |
|---|---|---|---|
| W29 | "Branding is Let There Be, in code and reference and the GitHub repo it will be let-there-be, and that needs to be consistent" | `docs/NAMING.md`, `scripts/check-name.sh` | done: `scripts/check-name.sh` runs with every check |
| W30 | English and German, "no weird text that doesn't translate well" | `docs/COPY.md` | done for phases 1 and 2: both languages seen on every page, the wizard and the tour read aloud |
| W31 | English is the default. German with "du" and Swiss spelling | `docs/COPY.md` | done: `texts.test.ts` refuses "Sie" and wrong spelling. Dates follow the language too |

## Use

| No. | What they said | Where | State |
|---|---|---|---|
| W32 | "A place where you can add apps and they show up in the sidebar" | `docs/SCREENS.md` | done: `tests/e2e/apps.spec.ts`, it appears for others without a reload |
| W33 | "Make all kinds of settings directly in the central web UI" | App settings in `docs/SCREENS.md` section 6 | part: address, name, group, rights and checks of an app are set here. The settings inside the apps come with each app (D73) |
| W34 | "EVERYTHING should be adjustable and customisable without being overwhelming" | `docs/CUSTOMISING.md`, `docs/UX.md` section 2 | done for our own interface: colours, picture, size, fonts, corners, density, Home, sidebar, words, keys, lists. The rest comes with the apps (D73) |
| W35 | Per person, with defaults | `docs/CUSTOMISING.md` section 1 | done: kept on the server per person, admins set and fix the defaults |
| W36 | "One search across all apps, and yes, hotkeys" | `docs/SCREENS.md` section 4, `DESIGN.md` section 12 | part: apps, pages, settings, people and actions are found, by keyboard. What is inside the apps comes with each app |
| W37 | "A wizard when it's first set up, to guide people through setting up their first account and app" | `docs/FIRST-RUN.md` section 1 | part: steps 1 to 4 are real, steps 5 to 10 come with hosts and installing |
| W38 | "A tutorial on screen that shows them where what is, that has an option to be skipped" | `docs/FIRST-RUN.md` section 2 | done: `tests/e2e/start.spec.ts`, for each role, both languages, skipped at every step |
| W39 | People can upload backgrounds | `docs/CUSTOMISING.md`, `docs/SECURITY.md` section 9 | done: `http/uploads.test.ts`, drawn anew on the server, one person's own |
| W40 | No phone use **yet** | `DESIGN.md` section 6 | open |
| W41 | Alerts in the UI first, phone later | `docs/SCREENS.md` section 7 | done for the interface: bell, page, muting, quiet hours. The phone comes later |
| W42 | A chat page, and a helper with context | `docs/HELPER.md` | part: chat and helper are designed with sample answers |
| W43 | Hermes may control the lab: "why not". Hermes is on all the time | `docs/HELPER.md` | open |

## Technology and lab

| No. | What they said | Where | State |
|---|---|---|---|
| W44 | Plain NGINX, connected to this UI for management. In a container, a VM or on a host: "all of that", and certificates | `docs/AGENT.md`, `docs/services/nginx.md` | open |
| W45 | OpenVPN and WireGuard and Tailscale | `docs/services/vpn.md` | open |
| W46 | Both: connect apps and install them | `docs/PROVISIONING.md` | open |
| W47 | No automatic search of the network for apps | D25 | open |
| W48 | Apps without an API: "make them have a usable API" | Bridges in `docs/CONNECTORS.md` | open |
| W49 | Add-ons by others, only approved ones | `docs/SECURITY.md` section 10 | open |
| W50 | VM consoles | `docs/services/proxmox.md` | part: the page is designed, the console itself comes with Proxmox |
| W51 | One Proxmox host now, could be clustered later | `docs/services/proxmox.md` | open |
| W52 | A domain and internal DNS exist or will. Assume nothing is set up | `docs/PROVISIONING.md`, `docs/services/nginx.md` | open |
| W53 | Runs in its own small VM with Docker, Debian 13 | `docs/ARCHITECTURE.md` | part: the image and its installer run on a fresh Debian 13 (`scripts/test-deploy.sh`). Making the VM itself comes with Proxmox |
| W54 | Updates of the UI: it tells you, you press, it backs up first | `docs/ARCHITECTURE.md` | done: page "Update Let There Be", backup first, goes back by itself. Not tried yet with a published release |

## Users and safety

| No. | What they said | Where | State |
|---|---|---|---|
| W55 | "Its own user management and rights management, the whole kaboodle including MFA" | `docs/SECURITY.md` sections 3 and 4 | done: users, groups, roles, rights per app, invitations, second factor. `docs/coverage/security.md` |
| W56 | MFA: "all of it" | `docs/SECURITY.md` section 3 | done: passkeys, one-time codes, recovery codes. `http/factors.test.ts` |
| W57 | Sign-in built in, "all kinds of stuff" | Single sign-on in `docs/SECURITY.md` section 3 | done: password, passkey, single sign-on with several providers, tried against a real Keycloak |
| W58 | Own account or shared, depending on a setting | `docs/SECURITY.md` section 4 | open |
| W59 | Reachable from home, VPN, internet: "all of it, configurable" | `docs/SECURITY.md` section 2 | done: three zones, each with its own rules. A real try from outside comes with the VPN |
| W60 | Ask before risky actions | `docs/SECURITY.md` section 7 | done for what exists: dialog, typed name, new sign-in, checked by the server. `http/confirm.test.ts` |
| W61 | "Log it all" | `docs/SCREENS.md` section 8 | done: `http/activity.test.ts`, cannot be changed, kept for a year |
| W62 | People outside the home: possible, off by default | D46 | done: off by default, opens only when everything it needs is right. `http/networks.test.ts` |
| W63 | This UI as sign-in for other apps: "maybe" | D40 | open |

## How it is built

| No. | What they said | Where | State |
|---|---|---|---|
| W64 | Instructions so specific that they cannot be misinterpreted. Ask any question | All of these files, `let-there-be-start` | done |
| W65 | The first run has the reference images or asks for them | `let-there-be-start` step 2 | done: all six present, `scripts/check-references.sh` |
| W66 | The setup script is incorporated, "I just want it to work" | `scripts/setup.sh` | open |
| W67 | Stop only for questions. If it is sure, go ahead | `CLAUDE.md` | part: followed since phase 0 |
| W68 | "It's all testing while in development." A completely fresh Proxmox to test on | `docs/TESTLAB.md` | open |
| W69 | The build machine is its own VM, separate from the owner's computer | `START-HERE.md` | open |
| W70 | "Completely open source", MIT, clean either way, public repository | `docs/OPEN-SOURCE.md`, `LICENSE` | part: public repository, MIT, licences checked automatically |
| W71 | "Figure it out" and "your picks" are decided with a reason, not skipped | `docs/DECISIONS.md`, OURS | open |

## Said later

New sentences from here on, with date.

| No. | What they said | Where | State |
|---|---|---|---|
| W72 | 29.12.2026, on commits: "santiagotoro2023 with no reference to Claude or anything" | D58, `CLAUDE.md` | done: identity set in the repository, checked in the log. The first commit stays, the owner chose that on 29.12.2026 |
| W73 | 29.12.2026, on the clickable design: "Oh i really like that, good job, continue with the rest" | `docs/STATUS.md` | done: the rest of phase 1 followed |
| W74 | 29.12.2026: "i dont like the current logo so maybe redesign that" | D60, `DESIGN.md` section 8 | done: replaced |
| W75 | 29.12.2026: "make the logo like a hand of god like that one painting", "looks good scaled down and is recognizable even when its pretty small" | D60, `DESIGN.md` section 8 | done: `scripts/artwork/logos/`, looked at from 168 to 16px in four accents. |
| W76 | 29.12.2026, on the first hand: "better than the old one", "the hand could be a bit hard to recognize at small sizes", "i like the general design of it" | `DESIGN.md` section 8 | done: wider gaps, thicker finger, larger light, 36px instead of 28 in the sidebar, a two-finger version for the browser tab |
| W77 | 29.12.2026, on the smaller logo: "yes" | D60 | done |
| W78 | 29.12.2026, on a network folder for films: "yes" | D61, `docs/PROVISIONING.md` section 7 | open |
| W79 | 29.12.2026: "add torrent support like as an app, add a way to add both jellyfin AND a torrent server and to connect the two together" | D62, `docs/services/qbittorrent.md` | open |
| W80 | 29.12.2026: "the design is a yes indeed, merge it and start phase 2" | D63 | done: merged, tag `phase-1` |
| W81 | 29.12.2026: "if a torrent server is configured people can request movies and stuff and settings for automatically downloading requested movies and shows and music", "all nice and configurable", "that you can manually download from the torrents", "make it a nice experience" | D64, `docs/services/requests.md` | open |
| W82 | 29.12.2026: "the applications just have their logo be the first letter, why not give them all their fitting logo but put into a style that is uniform and fits with the rest of the design like a little pixel-y like the other icons too" | D65, `DESIGN.md` section 8 | done |
| W83 | 29.12.2026: "there is no log out button at the moment?" | D66, `docs/SCREENS.md` | done |
| W84 | 29.12.2026: "using torrents to also be able to get games for RomM", "if there is a way to connect these different services, get it to be integrated into let there be", "a whole ecosystem centrally used from let there be", "a connection between jellyfin, torrent and romm and my local agent on ollama and my budget and the paperless stuff", "make it all synergize" | D67, `docs/TOGETHER.md` | open |
| W85 | 29.12.2026: "Plan for both of them" (Actual Budget and Firefly III) | D68 | open |
| W86 | 29.12.2026: "when i add a new app it uses a selected hypervisor as a container / vm host, the services dont all get installed on the same server, right? that would be quite terrible" | D70, `docs/PROVISIONING.md` sections 3 and 4 | open |
| W87 | 29.12.2026: "make sure those services run as efficiently as possible, i have 64gb of ram on my hypervisor at the moment so if something is running on it its either an efficient docker container or a well scaled vm that doesent hog unnecesairy recources, depends on the service of course" | D71, `docs/PROVISIONING.md` section 4 | open |
| W88 | 29.12.2026: "the most important first one is Ollama", "in the Let There Be settings there should be configuration to say hey use my ollama instance for the helper so the helper can actually do something", "i can select an instance", "then most importantly proxmox VE integration which should be a kind of guide like the first guide", "when you go to add apps it suggests you add a proxmox first since the other apps can easily be managed by Let There Be once proxmox is set up", "then wireguard and nginx and then the rest", "proper integration for all of them as we have said" | D72 | open |
| W89 | 29.12.2026: "i trust you to make it good so make it good" | No shortcuts, `CLAUDE.md` | always |
| W90 | 29.12.2026: "all the things i could configure in those apps i really want to be able to configure directly in let there be, for those first apps ESPECIALLY like leave nothing out but keep it in the same style and vibe", "nice and consistent everywhere", "later honestly having that for every app would be a dream" | D73 | open |
| W91 | 30.12.2026: "if there is yknow a graphics card installed on the proxmox it should be available to pass to the ollama instance so that if need be i can run more powerful models and stuff" | D74, `docs/PROVISIONING.md` section 4, `docs/services/ollama.md` | open |
| W92 | 30.12.2026: "build and test as much as you possibly can", "If you have questions you really cannot get around you can ask me them tomorrow, do everything you can do on your own now" | `CLAUDE.md`, "When to go ahead and when to stop" | always |
| W93 | 30.12.2026: "If you can get it done quicker, do so please, do testing yes but dont drag things out artificially" | D75 | always |
| W94 | 30.12.2026: "ollama nginx wireguard openvpn all need to be managed by let there be", "ollama and nginx and wireguard and everything should all be able to be deployed automatically by let there be" | D76 | open |
| W95 | 30.12.2026: "forget openvpn for now, doesent matter as much, just get nginx up and running and push it and put it on the server so i can test all of it" | D77 | open |
| W96 | 30.12.2026: "werde ich auf meinem test proxmox eine eigene instanz von let there be aufsetzen, deine instanz ist für dich zum entwicklen, wenn dann features ready sind werden diese auf das github gepusht und über den update let tehere be button sollte ich meine instanz dann ja aktualisieren können", "das im GitHub guidse stehen wie man das ganze aufsetzen muss", "am besten einfach ein setup script dafür", "migrationen wo nötig automatisch gemacht werden wenn man auf update geht" | D78, `docs/SETUP.md` | open |
| W97 | 30.12.2026: "if there is a newer version of the agent available that when the let there be instance is updated all of the agents on the machines upgrade to the newest agent version right?" | D79, `docs/AGENT.md` | done, `core/renewing.ts` |
| W98 | 30.12.2026: "beim release muss nicht die ganze test suite nochmals wiederholt werden das braucht einfach wieder zeit für etwas das wir schon verifiziert haben" | D80, `release.yml` | done |
| W99 | 30.12.2026, after installing 0.2.2 on their own Proxmox: "the installer for proxmox should allow me to set my own custom hostname (that goes for all services because people have different naming conventions...) and it should let me chose which datsastore", "the installer isnt very pretty" | D81, `deploy/install-on-proxmox.sh` | done |
| W100 | 30.12.2026: "on the 'try it' thing in the helper settings theres no stop button so i suspect when i left the page it kept the model loaded?" | D82 | done |
| W101 | 30.12.2026: "is there faster like quantized models that are similar / the same in performance", "expand the list of models shown in ollama for possible downlad and maybe have a litle information icon where i can see what pros and cons that model has" | D83, `docs/services/ollama.md` | done |
| W102 | 30.12.2026: "NGINX should not only be sites like not just :80 and :443 but also a reverse proxy for exmaple where RDP from the outside is given to be forwarded to some rdp port internally" | D84, `docs/services/nginx.md` | open |
| W103 | 30.12.2026: "does the let there be vm really need that much ram? It seems a bit extreme?" | D71, `deploy/install-on-proxmox.sh`: 1 GB | done |

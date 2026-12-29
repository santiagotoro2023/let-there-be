# Catalogue

All apps the owner wants, "bit by bit". In the app this is the page "Add app".

## How the catalogue works

- One file per app: `packages/catalogue/apps/<id>.json`. Fields: `id`, `name`, `category`, `summary` (en, de, at most 90 characters, what it does, no advertising), `website`, `defaultPort`, `detect` (path and what the answer must contain), `install` (true once a tested recipe exists), `level` (`tile`, `simple`, `full`), `testedVersions`, `missing` (link to its coverage file).
- The logo is `packages/catalogue/logos/<id>.svg`, in our pixels (`DESIGN.md` section 8, D65).
- **Phase 2 creates a file for every app below.** Everything starts at level `tile`. That is honest and already useful: status, link, embedding.
- Two things grow per app, bit by bit: **the recipe** (`docs/RECIPES.md`), so that it can be installed, and **the connector**, so that it has pages of its own. An app may get its recipe long before its pages.
- An app that needs special hardware, a Windows machine or a paid licence is marked so, and is not offered for installation if it cannot work.
- Before you write `defaultPort`, look it up in the project's own files: Dockerfile, compose file or documentation. Leave it out if you cannot confirm it, if it is 80 or 443, or if it is only for the first setup (AdGuard Home). All of them were read on 29.12.2026. The connect sheet shows it.
- `detect` is written when the app's recipe or connector is made, from a real answer of the running app. Nobody writes it from documentation: an answer that was never seen is a guess.
- A project that has been abandoned or renamed is noted here and shown to the owner in the next report, with a suggested replacement.

## Core, phases 3 to 9

Proxmox VE, NGINX, Paperless-ngx, Ollama, Hermes Agent, Jellyfin, qBittorrent, Radarr, Sonarr, Lidarr, Prowlarr (`docs/services/requests.md`), Nextcloud, WireGuard, OpenVPN, Tailscale.

## Wave 1, phase 11

Immich, Vaultwarden, AdGuard Home (its recipe already comes in phase 5, D57), Uptime Kuma, Proxmox Backup Server.

**Vaultwarden is special.** Its API returns only encrypted vaults, and the master password must never reach this app. It gets status, users, invitations and server settings through the admin page's interface if that is stable enough, and a link to the vault. Never build a vault viewer.

## Later waves, phase 12

**Recipes first:** the first wave of phase 12 gives as many apps as possible a tested recipe, because an app that can be installed with one click is worth more than one that has to be set up by hand. Then pages, five apps per wave, the most useful for most people first. The owner can change the order any time; do not wait for it.

| Category | Apps |
|---|---|
| Photos and files | Syncthing, Seafile, File Browser, Stirling PDF |
| Media | Navidrome, Audiobookshelf, Kavita, Komga, Calibre-Web, Tube Archivist |
| Notes and reading | BookStack, Outline, Joplin Server, Memos, Karakeep, Linkwarden, FreshRSS, Wallabag |
| Home | Home Assistant, Frigate, Mealie, Grocy, Homebox, Vikunja, Baïkal |
| Money | Ghostfolio, Wallos (Actual Budget and Firefly III come in phase 8, D68) |
| AI | Open WebUI, ComfyUI, LiteLLM, SearXNG, Whisper, Qdrant |
| Sign-in | Authentik, Authelia, Pocket ID, Keycloak |
| Network | Pi-hole, Technitium DNS, Headscale, NetBird, NetBox, UniFi Network, OPNsense |
| Monitoring | Grafana, Prometheus, Loki, Beszel, Netdata, Scrutiny, ntfy, Gotify |
| Containers and servers | Portainer, Komodo, Dockge, Cockpit, TrueNAS |
| Backup | Kopia, Duplicati, Backrest |
| Code and automation | Forgejo, Gitea, GitLab, Woodpecker CI, n8n, Node-RED, code-server, Semaphore |
| Communication | Matrix Synapse, Mattermost, Jitsi Meet, Mailcow, Stalwart |
| Security | CrowdSec, Wazuh |
| Remote and games | Guacamole, RustDesk, MeshCentral, Pterodactyl, RomM |

## Categories

They become the groups in the sidebar. A group appears with its first app and disappears with its last.

| ID | English | German | Icon | Key |
|---|---|---|---|---|
| `machines` | Machines | Maschinen | `server` | `g m` |
| `sites` | Sites | Websites | `globe` | `g s` |
| `documents` | Documents | Dokumente | `file-text` | `g d` |
| `ai` | Chat and AI | Chat und KI | `message-text` | `g c` |
| `media` | Media | Medien | `video` | `g e` |
| `files` | Files and photos | Dateien und Fotos | `folder` | `g f` |
| `network` | Network | Netzwerk | `shield` | `g n` |
| `monitoring` | Monitoring | Überwachung | `chart` | `g o` |
| `backup` | Backup | Backup | `save` | `g b` |
| `home` | Home and everyday | Haushalt | `lightbulb` | `g w` |
| `notes` | Notes and reading | Notizen und Lesen | `book-open` | `g r` |
| `money` | Money | Finanzen | `wallet` | `g y` |
| `access` | Passwords and sign-in | Passwörter und Anmeldung | `lock` | `g p` |
| `code` | Code and automation | Code und Automation | `code` | `g k` |
| `talk` | Communication | Kommunikation | `mail` | `g t` |
| `other` | Other | Weitere | `grid-3x3` | `g x` |

Portainer, Komodo, Dockge, Cockpit and TrueNAS belong to `machines`. CrowdSec, Wazuh and OPNsense to `network`. Guacamole, RustDesk, MeshCentral, Pterodactyl and RomM to `other`. Syncthing, Seafile, File Browser, Immich and Stirling PDF to `files`. The icon names exist in Pixelarticons 2.4.2 (checked).

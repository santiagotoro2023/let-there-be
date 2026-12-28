# Service files

One file per service: what to read first, which rights are needed, which calls exist, what the pages hold, how it is installed, what "done" means.

The calls listed here were read from each project's documentation or source in December 2026: Proxmox `pve-docs` API schema, Paperless-ngx `docs/api.md`, Ollama `docs/api.md`, Hermes Agent API server page, Jellyfin server source, Nextcloud developer manual, wg-easy source, OpenVPN and Tailscale documentation. They are a starting point, not proof. Confirm every call against the version you install, and correct the file if it differs.

**All services are new installs (D03).** So each one gets a recipe first, then its connector is built against the real, freshly installed app (`docs/TESTLAB.md`). The connector's `setup()` creates the first account and the API credential, so that nobody has to. Where a file says "the owner creates a token", that is only for connecting an app that already existed.

Every page list is the core. The full list is the coverage file (`docs/CONNECTORS.md`), and nothing from the original may be left out of it.

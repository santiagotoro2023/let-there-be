# Product

## What it is

**Let There Be** is one central web app for self-hosting. It installs, runs and connects the services someone wants at home, and shows all of them in one interface. It replaces a pile of bookmarks, a dozen different interfaces and a lot of terminal.

It is a standalone product under the MIT licence. Someone with an empty machine and no experience must get to a working first app with it. Someone who runs a cluster must not outgrow it.

## Who uses it

- **The owner.** Today one person, who knows Linux and Docker, has no homelab yet, and is building it with this. Later, many others with their own installation, some of them without any experience.
- **The people they invite:** family or friends who want films, photos, files or documents and must not see a server.

## What it must do

1. **Start from nothing.** One command, a wizard, a working first app (`docs/FIRST-RUN.md`).
2. **Create and run things itself.** Add a Proxmox host, choose an app, done: VM, container, data, address, certificate, account, backup (`docs/PROVISIONING.md`).
3. **Connect what already exists** just as well.
4. **Replace the original interfaces.** Everything a service's own interface can do can be done here (D09). What is still missing is said openly.
5. **Look and behave the same everywhere:** same lists, same pages, same confirmations, same words.
6. **Say within two seconds** whether everything is running, and if not, what is wrong and what to do.
7. **Adapt to each person** without overwhelming them (`docs/CUSTOMISING.md`).
8. **Give each person exactly the rights they need** (`docs/SECURITY.md`).
9. **Feel good** (`docs/UX.md`). This is a requirement like every other, not a wish.

## What it must never do

- Lose data, or leave someone unsure whether it did.
- Show a value it did not get from a service. Unknown is shown as unknown, with the time of the last good answer.
- Delete, stop or open something to the internet on its own (`docs/PROVISIONING.md` section 6 lists what is automatic).
- Become the only way in. Apps, their data and their original interfaces keep working when Let There Be is down, and the README says how to go on without it: everything is plain Docker, plain NGINX, plain Proxmox.
- Send data out. No analytics, no fonts, scripts or icons from other servers. It calls the internet only for what someone switched on or started: images and updates, the certificate authority, the DNS provider, Tailscale.

## How deep an app goes

| Level | Needs | Gives |
|---|---|---|
| Link | Name, address, icon | Status, response time, link, shown inside where the app allows it |
| Basic | A description file | Readings, tables, forms and buttons in the shared page types |
| Full | Code | Everything the original does |

Separately from that: "Can be installed", once there is a tested recipe.

## Services

First: Proxmox VE, NGINX, Paperless-ngx, Ollama, Hermes Agent, Jellyfin, Nextcloud, VPN (WireGuard, OpenVPN, Tailscale). Version one means all of these. Then everything in `docs/CATALOGUE.md`, bit by bit.

## Not now

- A phone version (D21) and phone notifications (D45).
- Being the sign-in for other apps (D40).
- Editing office documents in our own editor. They open in Nextcloud's.
- Other hypervisors than Proxmox VE. The engine keeps hosts behind one interface, so that one can be added.

## How we know it is good

- From a bare Proxmox to the first app in 15 minutes, with one command.
- For seven days the owner does all normal work without opening an original interface or a terminal.
- An action takes at most three clicks from Home, not counting the confirmation.
- Side by side with Hermes, a stranger says both come from the same maker.
- Nobody can tell which page was built first.

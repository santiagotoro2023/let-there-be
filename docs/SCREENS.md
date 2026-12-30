# Screens

What is on each screen, in order. Looks: `DESIGN.md`. Words: `docs/COPY.md`. What people can rearrange: `docs/CUSTOMISING.md`.

## Sidebar

The rail holds, from top to bottom: logo, Home, one button per group that has an app, pinned apps and pages, "Add app" (plus icon), then at the bottom Search (`Ctrl K`, so that it can also be found with the mouse), Helper (`Ctrl J`, only if a model is connected), Alerts, Help and Settings. The groups can be dragged into another order; right-click offers the same.

- **An added app appears at once** in its category's group (`docs/CATALOGUE.md`), without a reload and for everyone who may see it.
- A group with one app opens that app. A group with several opens the list panel with one entry per app at the top, and the chosen app's own list below.
- More entries than fit: the rail does not scroll. The last visible place becomes "More" with the rest in a menu.
- With "Show names" the rail is 240px wide and groups can be unfolded in place.
- Right-click or the menu key on an entry: Open in new tab, Open original, Rename, Change icon, Hide or Unpin, App settings, Customise sidebar, Move up and down.
- **Settings, Sidebar** does all of it in one list, by keyboard too: order, show or hide, own groups, names, and per app its group and whether it is pinned. A name somebody gives an app is used everywhere, for them alone. A pinned app leaves the place of its group, so nothing stands there twice.

## 1. First start

The wizard and the tour: `docs/FIRST-RUN.md`.

## 2. Sign in

Over the owner's default artwork, one card: logo, "Sign in with passkey" as primary, then name and password, then one button per SSO provider. Nothing else: no version, no app names, no list of accounts. Errors never say whether the name exists.

## 3. Home

Answers first: is anything wrong?

The page title is the state: "Everything is running." or "2 services need attention." No greeting. Below it the widgets from `docs/CUSTOMISING.md` section 4. "Needs attention" shows one row per problem: service, what, since when, and the action that fixes it, sorted by severity, then age.

With more pages, tabs stand under the title. The first page keeps the state as its title, the others show their name. Adding, renaming, moving and deleting pages is in the menu beside "Customise".

Guests and members see only their apps, problems of those apps and what they did themselves. No server data, no list of what runs, no network or version in the status bar: for them the lab does not exist.

## 4. Search (`Ctrl K`)

A dialog, 640px wide, 96px from the top. One field, results grouped by app, at most five per group, only what the person may see.

- Without input: the last six places, favourites, actions. `Ctrl D` makes the chosen line a favourite, or no longer; the line below says so and can be clicked.
- With input: pages and actions at once, then objects as each service answers. New groups are added at the end, nothing jumps under the cursor. A slow service shows "Searching {name}".
- `Enter` opens, `Ctrl Enter` opens the original. Actions still ask for confirmation. `Enter` before the first answer opens the first result as soon as it is there.
- **A name leads to the thing.** What can be done to it ("Restart: build-01") is offered only when the action itself is typed. Nobody who types the name of a machine and presses `Enter` wants to restart it.
- Every app can be found with its settings, and with its log if it has one.

## 5. List and detail

The page type most apps use, so that a new app feels known.

- **List panel:** title, main action, search, filter, rows with status and one second value. The selection is part of the address.
- **Detail page:** the thing's name as title, one line saying what and where it is. One visible main action, the rest in a menu. Tabs if there is more than one subject. Last entry in the menu: "Open in {service}".

## 6. Apps

As `reference/03`: tabs "Connected" and "Add app", search, groups by category. Up to twelve connected apps stand in one card, in the order of the groups; from thirteen on, each group has its title.

**Add app** lists the whole catalogue with logo, name, one sentence and level ("Full", "Basic", "Link only"). First entry: "Any web app" by address. Categories on the left, search on top, and three honest filters: "Can be installed", "Full pages", "Link only". Each app has its own page as in `docs/PROVISIONING.md` section 3, with "Install" and "I already have it".

**Proxmox first (D72).** As long as no host is connected, Add app begins with one card for admins: "Set up Proxmox first", with the sentence "Then Let There Be can install and look after your other apps itself." Button "Set up Proxmox", beside it "I have no Proxmox", which hides the card for good. It is a suggestion: connecting apps that already run works without it. The page of an app that could be installed says the same where its "Install" would be.

The button opens a **guide** in the frame of the wizard (`docs/FIRST-RUN.md` section 1: one question per page, "Back" loses nothing, closing the browser neither): what it will do and what it will never touch; the one line for the Proxmox shell with "Copy", and the page goes on by itself when the host answers; the host with its real CPU, memory and disks, "Is this the one?"; where apps, data and backups go; the network and its free addresses; done, with "Install your first app". Steps 5 and 6 of the wizard are the same pages, so nothing is built or asked twice.

**"I already have it"** opens the connect sheet:

1. Address. The app checks it and shows product and version.
2. Certificate, only if it is not publicly trusted: fingerprint and issuer, "Trust this certificate".
3. Credential fields with a short guide for a limited credential, written for this app, with commands to copy where that helps.
4. "Test connection" lists each permission it needs: yes, no, and what will not work without it.
5. Name, icon, group, and who may use it (admins only by default).
6. "Add". Possible with missing permissions after a clear warning, never without an answer from the address.

**An installed app** also has: Version and updates, Resources (memory, disk, what uses it), Data and backup (with "Restore"), Logs, Containers (state, restart, console), Address and certificate, "Remove app".

**On your devices.** An app that is mainly used on a phone or TV says how to get there: at the end of the wizard and on its page, with the address to copy. The recipe brings the sentence. Films, photos and files are what people installed it for; state, version and log are for admins only.

**App settings**, the same page for every app: Connection, Certificate, Credential (the old one is never shown), Accounts (shared or one per person), Access (who may do what), Look (name, icon, group, tabs), Refresh, Protected things, Alerts, Coverage ("What this app can do here" and "Not yet"), Activity, "Disconnect". Below it the settings **of the service itself**, if its API offers them, as in `reference/04`, so that they are made here and not in the original.

Of these a linked app without a connector has: Connection with its certificate, Access, Look (name, category), Behaviour (inside or in a new tab, how often it is asked, which answers count) and what it can do.

**Embedded apps** (D26) fill the stage under a 48px bar with name, reload and "Open in new tab". If the app refuses to be embedded, the page says so and offers the link. Detect it from its answer headers when connecting, not by showing an empty frame. An open app stays open when it stops answering: somebody may have typed something into it. One that is away when it is opened says so, and opens by itself when it is back.

## 6b. Lab

Pages for the machines themselves, in the group Machines:

- **Hosts:** one card per host with CPU, memory, disks, temperature if known, what runs on it, what is still free. "Add host" gives one line to paste in the Proxmox shell; the page waits and shows the host when it answers. Detail pages come from the Proxmox connector. Its **Administration** holds everything else that a host can be told, with a search (`docs/services/proxmox.md`, "Pages").
- **Map:** one page that shows how things belong together: internet, gateway, addresses, apps, VMs, hosts, libraries. Built from real data, each box opens its page. Click on an app: only what it depends on stays bright, so that "what breaks if I stop this?" is answered at a glance. A tidy column layout, no floating bubbles.
- **Libraries:** shared data, its size, which apps read or write it, whether it is backed up.
- **Backup:** calendar of the last 30 days per app and VM, last proven restore, space left, "Back up now", "Restore".
- **Updates:** all apps with a newer version, what changes (link to the project's notes), "Update" one or several.

## 7. Alerts

Newest first, tabs "Open" and "Resolved". An alert has a service, a sentence, a start and an end. It ends itself when the cause is gone. "Mute for" 1 hour, 1 day, 1 week, each person for themselves. The bell shows a count.

Built in: service not reachable for 2 minutes, credential rejected, certificate changed, certificate expires within 21 and 7 days or renewal failed, storage above 90%, a failed backup or task, an NGINX change that rolled back, five failed sign-ins, sign-in from a new device, this app's backup older than 26 hours.

## 8. Activity

Table: time, person, action, thing, result, the newest first; app, from where and address in the sheet. Filter by each, 100 entries at a time. Home shows the last changes and whoever was turned away, not every sign-in. A row opens a sheet with details, for NGINX with the diff. Admins see all, others only their own. Entries cannot be changed. Export as CSV: everything that fits the filters.

## 9. Settings

Groups and rows as `reference/04`, list of pages in the panel:

- **You:** Account, one page: password, second factor, recovery codes, accounts of other providers, signed-in devices, "Sign out". Later also My accounts in apps.
- **Appearance** as `reference/05`: accent, background, density, rail names, language, clock.
- **Sidebar and Home**, **Shortcuts**, **My alerts**, **Export and import**.
- **Lab** (owner and admins): Hosts, Storage and libraries, Domain and certificates, DNS, Backup, Updates of apps, Agents.
- **Administration** (owner and admins): Users, Groups, Roles, Invitations, Single sign-on, Networks and access, Defaults for everyone, Helper (which Ollama or Hermes and which model it uses, who may use it), Backup (of this app itself; it moves into the page under Lab when apps have backups too), Add-ons, Update Let There Be, Logs, About.

The person at the foot of the rail opens a menu with their name and role, "Your account" and "Sign out" (D66).

**Users:** table with name, role, groups, second factor, last sign-in, state. A user's page: role, groups, effective rights as a readable list with the reason for each ("from group Family"), devices, activity, "Reset second factor", "Block", "Delete".
**Roles:** a table of rights per app, see `docs/SECURITY.md` section 4. "View as this role" shows the app as that role sees it, without being able to act.
**Single sign-on:** the providers. Adding one shows the return address to copy, tests the connection before it saves, and shows a certificate that no authority vouches for to compare.

**Networks and access:** the three zones with their ranges, what is allowed from each, and what the app sees right now: "You are coming from 10.0.0.5, zone Home."

## 10. Error pages

- Not found: "This page does not exist." with a link to Home. The same text if the person may not know that it exists.
- App error: "This page crashed. The rest of the app still works." with "Reload page" and "Copy details" without credentials.
- No server when the app opens: "No connection to the server. Trying again." in the frame of the sign-in page. It asks every five seconds and goes on by itself.
- Server down while somebody works: the page stays, the status bar says "No connection to the server. Trying again." after three seconds, main buttons and switches are disabled, and whatever would still change something is refused at once. When it is back, everything on the page is asked again.

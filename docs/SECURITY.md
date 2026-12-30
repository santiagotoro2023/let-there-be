# Security

Whoever controls this app controls every machine and all data in the lab, and it may be reachable from the internet. Every rule here is a requirement with a test.

## 1. What we defend against

- Strangers on the internet, if internet access is on.
- Someone on the home network who finds the address.
- A person with an account who tries to do more than they may.
- A malicious website open in the same browser.
- A stolen backup or database file.
- A compromised service that attacks through its answers.
- An honest slip: the wrong VM, a broken NGINX file.

Not defended: someone with root on the machine this app runs on. Say so in the README.

## 2. Reachability

Three zones: **Home**, **VPN**, **Internet**. An admin sets the address ranges of the first two; everything else is Internet. The zone comes from the connection's address, or from `X-Forwarded-For` only if the request comes from `LET_THERE_BE_TRUSTED_PROXY`. A wrong proxy setting must fail towards Internet, never towards Home: a request with a proxy's headers from an unknown address counts as Internet, and so does one from the trusted proxy without them. Home starts as the private address ranges, VPN empty. An admin can add only ranges that nobody on the internet can have; a public one, such as the fixed address of a second home, takes an owner.

| | Home | VPN | Internet |
|---|---|---|---|
| Default | on | on | **off** |
| Second factor | as the role demands | as the role demands | always |
| Session without use | 7 days | 7 days | 12 hours |
| Level 3 and NGINX changes | yes | yes | off, can be switched on (D42) |
| Administration pages | yes | yes | off, can be switched on |
| Consoles (VM, container) | yes | yes | off, can be switched on |
| Sign in as owner | yes | yes | only with a passkey |

Each cell can be changed by the owner, except "second factor always" for Internet. Switching Internet on shows a checklist and refuses while one point fails: valid public certificate, every account has a second factor or is blocked for Internet, trusted proxy set and tested (the request that asks came through it, and it said for whom), backup younger than 26 hours. No change is saved that would shut out the person who makes it, from where they are at that moment. Port 8443 (emergency entrance) answers only Home and VPN: from the internet, only what the trusted proxy passes on gets an answer, even when Internet is switched on.

The README explains the three usual ways from outside, VPN, forwarded port and tunnel, and recommends the VPN.

## 3. Accounts and sign-in

- **Password:** at least 12 characters, checked against a bundled list of common ones (`scripts/common-passwords.mjs`; 46,000 as short hashes, so that nobody reads leaked passwords in our repository). Argon2id, 64 MiB, 3 passes, parallelism 1.
- **Second factors:** passkeys, one-time codes (TOTP, 30 seconds, one step tolerance, each code once), ten recovery codes (stored hashed, each once). A person can register several passkeys and name them.
- A passkey with user verification replaces password and code together.
- Owner and admins must have a second factor. A role can demand it for others (D37). Without it they can only reach the page that sets it up.
- Passkeys belong to a domain name and need HTTPS. `LET_THERE_BE_ORIGIN` gives the relying party ID. When opened by IP address, the page offers password plus code and says why.
- **Wrong attempts:** after 5 for one account wait 1 minute, doubling up to 15. Also 20 per address per hour. Never a permanent lock. The answer takes equally long for unknown names.
- **Invitations:** an admin creates a link that is valid for 72 hours and once, with role and groups. The link is shown to copy; e-mail is optional and needs an SMTP server in the settings. There is no open registration.
- **Single sign-on:** OpenID Connect with `openid-client`, authorization code flow with PKCE, several providers. Settings per provider: name, address, client ID and secret, which claim holds groups, and which group gets which role. New people: refuse (default, also when a group would give them a role) or create with a chosen role. The role follows the groups at every sign-in: the first group in the list decides, and whoever left all of them falls back to the role for new people. A provider never makes, changes or removes an owner. Per provider an admin says whether it asks for a second factor itself; otherwise we ask. The address and client ID of a provider cannot be changed later, because people are linked to it, and it cannot be removed while it is somebody's only way in. A certificate no authority vouches for is shown and confirmed once, as in section 8. The browser comes back to `/sign-in/back`, and only the browser that set out can finish, once and within ten minutes. Link an existing account only while signed in to it, never by matching e-mail addresses. An owner always keeps a local sign-in: nobody without a password can be appointed. LDAP, SAML and passwordless e-mail links are not planned: a provider such as Authentik translates them.
- **Setup code:** 8 characters in the server log, valid until the first account exists.
- **Way back in:** the command `let-there-be reset-access <name>` on the machine prints a link to a new password, valid once and for 72 hours. With its use the old password, second factors, links to providers and sessions end. Admins can make the same link under Users for people they may manage.

## 4. Roles and rights

Every request is checked on the server. The browser only hides what would be refused.

**Built-in roles**

| Role | May |
|---|---|
| Owner | Everything. At least one must exist. Only an owner can appoint or remove owners, change zones for Internet and restore a backup |
| Admin | Everything except that. Includes installing and removing apps |
| Member | Use the apps given to them, levels 1 and 2 there. No administration |
| Guest | See the apps given to them. Actions only if granted one by one |

Admins can copy a role and change it.

**A right** is `<app>:<area>:<action>`, for example `jellyfin-1:library:view` or `proxmox-1:guest:shutdown`. Each connector lists its areas and actions with a readable name, so the table of rights is built from the connectors and a new app brings its own.

- Shortcuts: "See", "Use" (levels 1 and 2), "Manage" (everything including the app's settings) per app and per area.
- Rights can be narrowed to single things: one VM, one tag, one folder, one library.
- Rights come from role, groups and direct grants, added together. There is one exception, "never", which beats everything except the owner role.
- Lists, search, counts, alerts, events and widgets are filtered by the same check. A person never learns from a number, a name or an error that something they may not see exists.
- Nobody can give a right they do not have.
- Changes to rights work at once in open sessions.
- One table-driven test walks through every route and every action with every built-in role, no session, and a session whose rights were just removed. A new route without an entry in that table fails the build.

**Accounts in the services** (D39), chosen per app:

- *One per person:* each person enters their own credential under "My accounts in apps". The service's own rights apply on top. Default for Paperless-ngx, Jellyfin, Nextcloud and other apps with users.
- *Shared:* one credential for all. Then only this app's rights protect the data, and the app settings say so in one sentence.

## 5. Sessions

- 256-bit random token, only its SHA-256 in the database.
- Cookie `__Host-let-there-be`: `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`.
- Ends as in section 2, after 30 days at the latest. People see and end their own sessions, admins everyone's.
- New session token after signing in, after the second factor, after signing in again and after a new password. Changing the password ends all other sessions. A changed role needs no new token: rights are never kept in a session but read at every request, and nobody but that person's browser could be handed one.
- Actions marked "sign in again" need a sign-in younger than 10 minutes.
- Writes need a matching `Origin` and the header `X-Requested-With: let-there-be`. WebSockets check `Origin` too, because cookies alone do not protect them.
- A console (VM, container, host) is opened by the server, never by the browser: the key of the app and the ticket of the host stay here. The page gets a token that works once, for 30 seconds, for the same session. While somebody sits there, session, right and network are looked at every 5 seconds, and the first no hangs up. The activity log says who opened which one, never what was typed.

## 6. Credentials of services

- AES-256-GCM, a fresh 96-bit nonce per value. Connection ID, field name and person go in as additional data, so a ciphertext cannot be moved.
- The 256-bit master key is in the file `LET_THERE_BE_MASTER_KEY_FILE`, outside the data folder and the backup. The server does not start if others can read the file.
- `let-there-be new-key` on the machine makes a new master key and encrypts everything again, in one step or not at all. The command stops the server for it. Only then the container may write the key file. The new key goes into the same file beside the old one, and the old one is removed at the end, so an interruption loses nothing. Codes on paper go on working. A database with somebody else's key does not start and says why. Backups from before need the old key.
- After saving, a credential never goes to the browser again, not even masked.
- The fewest rights that work. Each service file lists them. The connection test says if a credential can do more than needed.
- Every value that goes through the vault or into a header of a call is remembered in memory and removed wherever it turns up again: log, error messages, activity (`hide` and `withoutValues` in `log.ts`, with their own tests). Fields with telling names are removed even if the value is unknown. Values shorter than six characters are only caught by their field name. The recorder for fixtures has to use the same function.

## 7. Dangerous actions

The server enforces the level (`core/confirm.ts`, `POST /api/confirmations`). For level 3 it checks the typed name itself. A confirmed action carries a token the server made for exactly this person, action and object, valid for 2 minutes and once.

| Level | Behaviour | Examples |
|---|---|---|
| 1 | Runs at once, with Undo if possible | Start, tag, rename, mark, pause playback, enable a VPN client |
| 2 | Dialog that names the object and the consequence | Shut down, restart, stop, change hardware, delete a snapshot, move to the trash, delete a model, disable a VPN client, cancel a task |
| 3 | Dialog, type the object's name, sign in again if older than 10 minutes | Delete a VM, roll back a snapshot, restore over an existing VM, delete a backup, empty a trash, delete a VPN client, disconnect an app, delete a user, switch on Internet |
| NGINX | Diff, test, apply, keep or roll back (`docs/AGENT.md`) | Every NGINX or VPN server configuration change |

Several objects at once raise the level by one, up to 3.

**Protected things**, marked per app: any action that stops or deletes one is level 3 and says what will stop working. The app proposes the VM it runs on, NGINX, VPN, DNS and the gateway. When a person comes through the VPN, stopping the VPN is refused. On the first connection to Proxmox the app asks which VM it runs on.

**Activity log** (D43): who, what, to whom, from where and with what result, also when it failed. A route that writes does not compile without saying what the log says about it (`http/route.ts`). Sign-ins count too, right and wrong; a name nobody has is not written down, because people sometimes type their password there. Triggers in the database refuse every change to an entry, and every deletion before a year is over. Admins see everything from networks where administration is allowed, everybody else only their own.

## 8. Calling services

- Only the configured base address of a connection. HTTPS where the service offers it. HTTP is allowed with a notice, because Ollama has nothing else.
- Adding hosts and apps is for admins only. Loopback, link-local and cloud metadata addresses are refused after resolving the name, on every connection, so that a name cannot change its target.
- Redirects to another host are errors.
- **Self-signed certificates:** an admin confirms the SHA-256 fingerprint once, and only that certificate is accepted. Use a custom `connect` for undici that compares `getPeerCertificate().fingerprint256` before the first byte is written, with session reuse off, because a resumed session may carry no certificate. A changed certificate stops all calls and raises an alert. There is no "ignore certificate errors".
- **Answers are untrusted.** Validate with zod, limit the size (10 MB, except streams; what comes packed counts unpacked), show text as text. Markdown is drawn part by part (`ui/Markdown.tsx`): HTML in it is only text, and pictures become links, so nothing is loaded from elsewhere. Links get `rel="noopener noreferrer"`.
- **Searching the web in a chat** (`core/web.ts`) is off until somebody switches it on for that chat, because what the model searches for leaves the house. It needs the right `use` in the area of the account. The model may open only addresses that a search of this question has found or that the person has written: otherwise a page could talk it into an address that carries off what was said. The pages are fetched by the search service, never by us, so nothing in the home network can be reached that way. The helper cannot search the web, because it sees the house. Tests: `http/chats.test.ts`.
- **Files** reach the browser with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`. Images are checked by their first bytes and shown with `<img>`. **PDFs are drawn by pdf.js** on a canvas, with `isEvalSupported: false` and scripting off. No browser frame for PDFs: Chromium does not show them in a sandboxed frame, and an unsandboxed one would run foreign content on our address. HTML and SVG from a service are never served on our address.
- **Embedded apps** are framed from their own address, never through ours, with `sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"`. If the app has the same address as ours (host and port), embedding is refused.

## 9. This app's own answers

`Content-Security-Policy: default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; frame-src <embedded apps only>`. `frame-src` is built from the connections that are set to embed and visible to this person, otherwise `'none'`. A page itself also gets `'nonce-<random>'` in `style-src`, 128 bits, new for every page and written into its `<meta property="csp-nonce">`: CodeMirror, dnd-kit and xterm bring styles of their own, and `ui/nonce.ts` hands it to them. Every browser test fails if this policy blocks anything. Plus `Referrer-Policy: no-referrer`, `nosniff`, `Cross-Origin-Opener-Policy: same-origin`, and HSTS on the domain name only.

Uploads (icons, backgrounds, pictures in chats): at most 10 MB, PNG, JPEG, WebP or AVIF by content, re-encoded with sharp, metadata removed, random file name (128 bits). SVG uploads are drawn to pixels on the server. The file is sent as it is, one per request, so no form has to be taken apart. All other loaders of libvips are switched off, at most 120 megapixels and 20 seconds per picture, one picture after the other, 30 per hour and kind (200 for chats) and 20 backgrounds per person. A picture is given out only to whoever uploaded it, and to everyone once an admin has made it a default; an admin cannot do that with somebody else's. A chat takes only pictures that the same person has uploaded for a chat; the model gets them as JPEG. They go when no message has them any more. Tests: `http/uploads.test.ts`, `http/chats.test.ts`.

## 10. Add-ons (D27)

An add-on is a description file (`docs/CONNECTORS.md`, simple connector), never code. An admin sees its source, the address and the paths it will call, its actions with their levels, and approves this exact file by its SHA-256. A changed file must be approved again.

## 11. Chat models inside the lab (D32)

The helper acts only through the gate in `docs/HELPER.md`: it proposes, the person sees action, object and consequence, and confirms with their own rights. A model's answer can never confirm anything. Without a person, Hermes has a built-in role "Assistant": reading only, chosen apps, one revocable key, 60 requests a minute.

## 12. What the app may do on hosts

- The Proxmox key has the rights listed in `docs/services/proxmox.md`: it sees everything and changes only what lies in the pool `let-there-be`. Whoever wants to manage the whole host here chooses that in the guide on purpose. There is one key; a new line replaces it and its rights.
- The line for the Proxmox shell is worth as much as the admin who asked for it. Making one needs a sign-in fresher than 10 minutes. It works once and for half an hour, only while that admin is still signed in and still an admin, and we keep only what its code becomes when hashed. The host is believed only after we have reached it ourselves, with the certificate it named and with the key it handed over. If our own certificate is one that nobody vouches for, the line pins its public key.
- `let-there-be add-host` connects a host without an account, for the installation. Only root on the machine of this app can call it, who could give themselves any account with `reset-access` anyway. The key comes over the standard input, and the host is checked in the same way.
- A file for a service goes through us as a stream. Only who may do the action can send one, and that is asked before the first byte is read.
- A pinned certificate is replaced without a question only when the service was given the new one through Let There Be itself, over the connection with the old one. The old one counts for 20 seconds more, because the service changes over bit by bit.
- A key that a service makes for somebody (a token in Proxmox) is shown once and stored nowhere with us. Closing the window is the end of it.
- The user, key, roles and pool that Let There Be uses in Proxmox can be seen in its administration, but not changed there: that would lock us out. A new line for the shell changes them.
- Restarting or shutting down a host, its network, a storage made of a whole disk, deleting a storage, a user or a realm, and the services that carry the host's own pages are level 3.
- The machine that Let There Be runs on, and those marked as protected, are level 3 to stop. The first cannot be deleted from here.
- A machine that we make gets an SSH key of its own for its first minutes. Afterwards it is taken off the machine and deleted here, and password sign-in was never on. The first key of the machine is believed, because nobody has another one to compare it with.
- The agent in an app VM controls Docker there, which means root in that VM. That is why apps from the internet get their own VM, and why the agent accepts only the calls in `docs/AGENT.md`, never a free command.
- App VMs may talk to: their DNS server, the internet for images and updates, and apps they are linked with. Not to the Proxmox host, not to this app's administration, not to other VMs. Set with Proxmox's firewall on the VM and tested from inside a VM.
- Recipes cannot ask for more than `docs/RECIPES.md` allows. The checker runs when a recipe is built **and** again before each installation.

## 13. Supply chain

Lockfile, exact versions, install scripts blocked except those listed, `pnpm audit` at the end of each phase. Images pinned by digest. Releases, the agent's binaries and the catalogue are signed (cosign or minisign), and the signature is checked before use. Nothing loaded from other servers at runtime.

## 14. Backup of this app

Every night at 02:30 with SQLite's backup function into `LET_THERE_BE_BACKUP_DIR`: 14 daily, 8 weekly, plus uploads. The master key is not in it. The app says so in one sentence and tells the owner to keep the key elsewhere. Every backup is read again and compared before it counts. An alert tells admins when the last one is older than 26 hours. Only an owner restores one, with its name typed and a fresh sign-in; what is there is backed up first. Sessions are not brought back, so a stolen backup signs nobody in, and everybody signs in again after a restore. Restoring is tested in CI, and once by hand in phase 10.

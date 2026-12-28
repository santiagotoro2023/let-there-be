# Start here

This repository holds the complete brief for Claude Code to build Let There Be. You need about 20 minutes, most of it waiting.

## 1. Make the build machine

A VM of its own with Debian 13, 4 cores or more, 16 GB memory (8 GB is the minimum), 100 GB disk. If it runs on Proxmox, set its CPU type to `host`. That way Claude Code can test Proxmox inside it as well.

As your normal user:

```bash
sudo apt-get install -y git
git clone https://github.com/santiagotoro2023/let-there-be
cd let-there-be
bash scripts/setup.sh
```

It is your own setup script with everything added that this project needs: Node.js 26, pnpm, Docker, a few checking tools. It uses `sudo` for packages and Docker and can be run again at any time. Then **log out and in once**, so that Docker works, and check:

```bash
bash scripts/preflight.sh
```

## 2. Add the six screenshots

They are not in this repository, because it is public. Copy the six pictures from the download into the folder `reference/`, under the names they already have. If you forget it, Claude Code asks for them and waits.

## 3. Start

```bash
claude
```

and in Claude Code:

```
/let-there-be-start
```

It checks the machine, looks at the pictures, asks the few questions that are still open and begins with the design.

## 4. Afterwards

- `/let-there-be-next` goes on where it stopped. Use it at the start of every new session.
- **After phase 1 it stops and shows you the clickable design.** Say what you do not like, as often as you want. Nothing else is built before your yes.
- After that it goes on by itself, reports after each phase, and stops only if it has a question or needs you: to run a line on the Proxmox machine, or to type a credential into the app.
- `/let-there-be-check <page>` checks one page thoroughly. `/let-there-be-service <app>` adds an app.

Never paste a password or key into the chat. The app has forms for them.

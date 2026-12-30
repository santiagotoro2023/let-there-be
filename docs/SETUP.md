# Setting it up

## On a Proxmox host

In the shell of the host, as root:

```sh
bash -c "$(curl -fsSL https://github.com/santiagotoro2023/let-there-be/releases/latest/download/install-on-proxmox.sh)"
```

What it makes:

- a virtual machine with Debian 13, called as you like: 2 cores, 1 GB of memory, a disk of up to 40 GB that only takes what is used,
- a user `let-there-be@pve` with a key, roles for it and a resource pool "let-there-be",
- the image of Debian in `/var/lib/vz/import`, so that the next machines need no download. If no storage takes such images yet, the storage "local" is allowed to,
- a name for each graphics card, so that it can be given to Ollama later.

Your other machines are not touched. If anything fails on the way, the half finished machine is removed again.

**What it asks.** The name of the machine, which is also its hostname. The storage for its disk and the bridge, if there are several. The address. Enter takes what stands in the brackets. Then it shows what it will make, and begins after your yes.

**The address.** Let There Be is opened at a fixed address. Take one outside the range that your router gives out, for example `192.168.1.20/24`. If you leave it empty, tell your router afterwards to always give this machine the same one.

**How much it may do.** By default it changes only machines that it has made. With `--scope whole` it may do everything on this host.

**Options.** They go behind the line above, after a `--`:

```sh
bash -c "$(curl -fsSL https://github.com/santiagotoro2023/let-there-be/releases/latest/download/install-on-proxmox.sh)" -- --address 192.168.1.20/24 --memory 2048
```

| Option | Without it |
|---|---|
| `--address 192.168.1.20/24` | It asks |
| `--scope own` or `whole` | `own` |
| `--name` | It asks, and proposes `let-there-be` |
| `--storage`, `--bridge` | It asks if there are several, and proposes the storage with the most space and the bridge that leads out |
| `--id` | The next free number |
| `--cores`, `--memory`, `--disk` | 2, 1024 (MiB), 40 (GiB) |
| `--origin https://home.example.com` | The address of the machine on port 8443 |
| `--yes` | It asks. With it, it takes what it would have proposed |

## On any other machine with Debian 13

```sh
curl -fsSLO https://github.com/santiagotoro2023/let-there-be/releases/latest/download/install.sh
sudo bash install.sh
```

It installs Docker from Debian and puts everything into `/srv/let-there-be`. You connect a Proxmox host later: Add app, "Set up Proxmox".

## The first minutes

1. Open the address. The browser warns once, because the machine made its certificate itself.
2. Type in the setup code. It keeps others in your network from being faster than you.
3. Make your account and follow the steps.
4. **Copy the master key somewhere else**, for example into your password manager. Without it, no backup can be restored. In the shell of the Proxmox host, with the number of the machine that the installer showed:

   ```sh
   qm guest exec <number> -- cat /srv/let-there-be/master.key
   ```

Then "Add app" sets up Ollama, WireGuard or NGINX. Each gets a small machine of its own on your host, which needs a way to the internet while it is set up.

## Updating

Let There Be looks for a new version once a day and tells you. "Look now" under Settings, "Update Let There Be", looks at once. "Update" then

1. checks that the new version is signed by this project,
2. makes a backup,
3. starts the new version, which brings the database up to date by itself,
4. goes back to the old version, with all its data, if the new one does not start.

It takes about a minute. Your apps keep running. After that, the small programs (agents) on the machines of WireGuard, NGINX and Ollama are renewed by themselves, if Let There Be has made these machines. If you installed one by hand, an alert tells you, and "Renew" in the settings of the app shows the line to run. The same by hand, on the machine: `sudo let-there-be update 0.3.0`.

## On the machine itself

You get there from the shell of the Proxmox host with `qm guest exec <number> -- <command>`.

| Command | Does |
|---|---|
| `let-there-be status` | Whether it runs, and which version |
| `let-there-be backup`, `backups`, `restore <ID>` | Make a backup, list them, go back to one |
| `let-there-be reset-access <name>` | A link to a new password for somebody who cannot get in |
| `let-there-be help` | Everything else |

The settings are in `/srv/let-there-be/settings.env`, the backups in `/srv/let-there-be/backup`.

## Removing it

Delete the machines that it made, and its own, on the page of the host in Proxmox. Then in the shell of the host:

```sh
pveum user delete let-there-be@pve
```

The pool "let-there-be" and its roles can go as well, under Datacenter, Permissions.

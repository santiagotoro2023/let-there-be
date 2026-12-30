# NGINX (plain)

Phase 4. Group Sites. Headline on Home: "{n} sites, next certificate expires in {days} days", or the problem.

Plain NGINX has no management API. Everything goes through the agent: `docs/AGENT.md` holds where it runs, its calls, the change procedure and certificates. Read it first.

**Installing.** The recipe `gateway` makes a small VM of its own (1 core, 1 GB, 10 GB) with NGINX from nginx.org's stable Debian packages and the agent. Not a container: the gateway must come up before everything else and with nothing else. It gets a default site that answers unknown names with 444, sensible TLS settings (TLS 1.2 and 1.3), and a separate access log per site.

An existing NGINX on a host, in a VM, in LXC or in Docker is connected instead (D28).

## Files the app creates

- One file per site: `conf.d/let-there-be-<site>.conf`, plus one common file `conf.d/00-let-there-be-common.conf`. Before the first use, check with `nginx -T` that `conf.d/*.conf` is included inside `http`. If the owner uses `sites-available` and `sites-enabled`, follow that instead: file in the first, relative link in the second.
- First lines: `# Managed by Let There Be. Changes made here by hand are detected and kept.`, the SHA-256 of what follows, and the form it was made from.
- If the SHA-256 differs, somebody has changed the site by hand. Then there is no form until somebody chooses "Bring back the form" (with diff).
- Handwritten files are shown, read, and can be edited in the raw editor. The app never reformats, moves or converts them by itself.

Common file:

```nginx
map $http_upgrade $app_connection_upgrade {
    default upgrade;
    ''      '';
}
```

Site template. This version was tested. Lines marked with a condition appear only when it holds.

```nginx
server {
    listen 80;
    listen [::]:80;                      # only if the host has IPv6
    server_name docs.example.ch;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;                      # NGINX older than 1.25.1: "listen 443 ssl http2;"
    listen [::]:443 ssl;                 # only if the host has IPv6
    http2 on;                            # only from NGINX 1.25.1
    server_name docs.example.ch;

    ssl_certificate     /etc/ssl/lab/docs.example.ch/fullchain.pem;
    ssl_certificate_key /etc/ssl/lab/docs.example.ch/privkey.pem;

    client_max_body_size 100m;

    location / {
        proxy_pass http://10.0.0.20:8000;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header Upgrade           $http_upgrade;
        proxy_set_header Connection        $app_connection_upgrade;
        proxy_connect_timeout 5s;
        proxy_read_timeout    300s;
        proxy_send_timeout    300s;
    }
}
```

**Ports (D84).** What is no website goes on as it comes, over TCP or UDP: a remote desktop, SSH, a game. All of them stand in one file, `let-there-be-ports.conf`, with the same first lines as a site. The first time, `nginx.conf` gets a block `stream` at its end that includes it, or one line in the block that is there already.

```nginx
# Remote Desktop
server {
    listen 3389 so_keepalive=on;         # a second block with "listen 3389 udp reuseport;" for UDP
    listen [::]:3389 so_keepalive=on;    # only if the host has IPv6
    allow 192.168.1.0/24;                # only if not everybody may connect
    deny all;
    proxy_pass 192.168.1.50:3389;
    proxy_connect_timeout 5s;
    proxy_timeout 12h;                   # 10m for UDP, which never says that somebody has gone
}
```

`reuseport` is needed: without it, the packets of one client reach several workers in turn. The packages of nginx.org have `stream` built in. Those of Debian and Ubuntu need `libnginx-mod-stream`; the agent says whether it is there. A port that something else on the machine uses is only noticed when NGINX takes over the files: the change then goes back at once and says "Address already in use". The machine behind sees NGINX as the one who connects, not the person.

Both conditions are real: NGINX 1.24 rejects `http2 on;`, and `nginx -t` fails on `[::]` on a host without IPv6. Detect both, never assume.

`X-Forwarded-For` is replaced, not appended, because this NGINX is the first proxy. If the owner has another proxy in front, ask before changing it.

## Pages

**List panel:** Sites, Certificates, Ports, Files, History, then every site with its target, and "No answer" if the app behind it is silent.

**Sites:** table of names, targets, whether the app behind answers, encrypted or not, made here or by hand. "New site" opens the form in a sheet.

**A site** made here has the same form on its page: names (several), app or address, who may open it (everybody, or listed networks), the certificate (one that holds for all its names is proposed), and under "All options" always encrypted, connections that stay open, largest upload and more lines for NGINX. Above it stands what is so now, below it the log with visits and errors. Menu: turn off, delete. A site that somebody changed by hand shows no form, and offers the file or the last form. A handwritten one leads to its file.

**Every change** goes through one dialog: what it does to each file, what NGINX says to it, then "Apply". Then the countdown stands on top of every page of NGINX until somebody answers.

**Ports:** table of forwarded ports with the port at NGINX, where it leads, whether somebody answers there (only for TCP), made here or by hand. "Forward port" offers Remote Desktop, SSH and Minecraft filled in. If the port leads to remote access, a shared folder or a database and everybody may connect, the form says what that means and points to WireGuard. Below stands that the router has to forward the port as well.

**Files:** the whole folder, with the raw editor. Private keys and password files are listed and never opened. Saving leads to the same dialog.

**Certificates:** table with names, state, end, sites, how it is renewed, issuer. "How certificates are got" says who keeps the DNS of the domain and what opens it, an email, and under "All options" another authority with its root, DNS servers to ask and a fixed wait. The list of DNS providers and their fields comes from `lego` itself: `scripts/dns-providers.mjs` writes `connectors/nginx/providers.json`, to be run again with every new version. "New certificate" (over the DNS or port 80), "Renew now", "Import", "Replace", "Delete". Getting one is a task whose log shows what the authority says. The form suggests a wildcard, so that names of internal apps do not appear in public certificate logs. An alert comes when a renewal fails, and when one ends within 21 days, or within a quarter of its life if that is shorter.

**History:** the last 100 changes with their outcome. "Undo this" leads to the same dialog.

## DNS

Every site needs a name that leads to the gateway. Three cases, chosen once in the wizard: a wildcard entry in the router or existing DNS server (the app shows it exactly and tests it), AdGuard Home from the catalogue (entries are made by themselves), or the public DNS pointing to the private address (works everywhere, some routers block it; test and say so).

## Done when

- [ ] Create, edit, disable and delete a site, on a fresh gateway and on an existing NGINX with handwritten files.
- [ ] A syntax error, a missing certificate file and an unknown host each end with the old configuration on disk and running, and with a message that names file and line.
- [ ] Everything under "Done when" in `docs/AGENT.md`.
- [ ] Installing an app gives it a working HTTPS name without a further click.
- [ ] The app is still reachable on port 8443 while NGINX is stopped.

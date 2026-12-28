# NGINX (plain)

Phase 4. Group Sites. Headline on Home: "{n} sites, next certificate expires in {days} days", or the problem.

Plain NGINX has no management API. Everything goes through the agent: `docs/AGENT.md` holds where it runs, its calls, the change procedure and certificates. Read it first.

**Installing.** The recipe `gateway` makes a small VM of its own (1 core, 1 GB, 10 GB) with NGINX from nginx.org's stable Debian packages and the agent. Not a container: the gateway must come up before everything else and with nothing else. It gets a default site that answers unknown names with 444, sensible TLS settings (TLS 1.2 and 1.3), and a separate access log per site.

An existing NGINX on a host, in a VM, in LXC or in Docker is connected instead (D28).

## Files the app creates

- One file per site: `conf.d/let-there-be-<site>.conf`, plus one common file `conf.d/00-let-there-be-common.conf`. Before the first use, check with `nginx -T` that `conf.d/*.conf` is included inside `http`. If the owner uses `sites-available` and `sites-enabled`, follow that instead: file in the first, relative link in the second.
- First line: `# Managed by Let There Be. Changes made here by hand are detected and kept.`
- The app remembers the SHA-256. If it differs, the site is marked "Changed by hand". The form is replaced by the raw editor until the owner chooses "Use my version" (stays raw) or "Restore the form's version" (with diff).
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

Both conditions are real: NGINX 1.24 rejects `http2 on;`, and `nginx -t` fails on `[::]` on a host without IPv6. Detect both, never assume.

`X-Forwarded-For` is replaced, not appended, because this NGINX is the first proxy. If the owner has another proxy in front, ask before changing it.

## Pages

**List panel:** all sites. Row: main name, target, status of the target, warning if the certificate runs out soon. Marks for "Changed by hand" and "Handwritten".

**Site (created by the app):**
- Overview: names, target, certificate with expiry, last check of the target.
- Edit, in a sheet: names (several), target (scheme, host, port; offers known machines and services), WebSocket on or off, largest upload, access (everyone, or only listed networks), certificate (from those found), forced HTTPS, extra directives in a small editor under "Advanced".
- Configuration: the resulting file, read-only.
- Logs: access and error log for this site, if it has its own.
- Menu: Disable, Delete, Open site.

**Every change** goes to one page: the diff on top, the test result under it, then "Apply". After applying, the countdown fills the top of the page and stays visible on every other page until it is answered.

**Files:** tree of the configuration folder with the raw editor. Saving leads to the same diff page.

**Certificates:** table with names, issuer, expiry, used by, next renewal. "New certificate", "Renew now", "Import", "Delete". Wildcard certificates by default, so that names of internal apps do not appear in public certificate logs.

**History:** all changes with diff and "Go back to this version".

## DNS

Every site needs a name that leads to the gateway. Three cases, chosen once in the wizard: a wildcard entry in the router or existing DNS server (the app shows it exactly and tests it), AdGuard Home from the catalogue (entries are made by themselves), or the public DNS pointing to the private address (works everywhere, some routers block it; test and say so).

## Done when

- [ ] Create, edit, disable and delete a site, on a fresh gateway and on an existing NGINX with handwritten files.
- [ ] A syntax error, a missing certificate file and an unknown host each end with the old configuration on disk and running, and with a message that names file and line.
- [ ] Everything under "Done when" in `docs/AGENT.md`.
- [ ] Installing an app gives it a working HTTPS name without a further click.
- [ ] The app is still reachable on port 8443 while NGINX is stopped.

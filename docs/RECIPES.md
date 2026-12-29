# Recipes

A recipe says how one app is installed, updated, backed up and removed. It is data, not code: `packages/catalogue/apps/<id>/recipe.yaml`, beside `app.json` and the logo. Sketch; make it exact in phase 5 with a schema and a checker:

```yaml
id: paperless-ngx
version: "x.y.z"                      # newest version tested by us, never "latest"
isolation: shared                     # shared, own-vm
trust: internal                       # internal, media, public
needs: { memory: 2GB, disk: 10GB, cores: 2 }

services:
  db:
    image: docker.io/library/postgres:17@sha256:...
    environment: { POSTGRES_PASSWORD: { secret: db_password } }
    volumes: [ { db: /var/lib/postgresql/data } ]
    health: { command: ["pg_isready", "-U", "postgres"] }
  app:
    image: ghcr.io/paperless-ngx/paperless-ngx:x.y.z@sha256:...
    after: [db]
    environment:
      PAPERLESS_URL: { value: "https://{host}" }
      PAPERLESS_ADMIN_USER: { value: "{admin}" }
      PAPERLESS_ADMIN_PASSWORD: { secret: admin_password }
    volumes: [ { data: /usr/src/paperless/data } ]
    health: { http: /, port: 8000 }
    web: { port: 8000, websocket: true, maxUpload: 500MB }

questions:                            # only what cannot be guessed
  - { id: ocr, type: choice, options: [deu+eng, deu, eng], default: deu+eng }

setup: connector                      # the connector's setup() creates account and API credential
backup:
  dump: { service: db, command: ["pg_dump", "-U", "postgres", "paperless"] }
  include: [config, data]
update:
  policy: ask
  stops: []                           # versions that must not be skipped
```

The names, variables and ports above are an illustration. **Take the real ones from the project's own installation guide** for the version you pin, and note the page in the recipe.

## Rules

- Images from the project itself or Docker's official library, by version **and** digest, for amd64 and, where it exists, arm64. No image from an unknown person.
- Secrets are made by the app (32 random bytes), stored in its vault and given to the container as a file where the image supports it, otherwise as a variable.
- Not allowed: `privileged`, `network_mode: host`, the Docker socket, folders outside the app's own, extra capabilities. An app that truly needs one gets `isolation: own-vm` and a line `why:`, which the person sees before installing.
- No port is published to the network except through NGINX. The recipe can name an exception with `why:`, closed until the person opens it. So far only qBittorrent and the network folder. Databases are reachable only inside the app's own network.
- Each app gets a memory limit and restarts by itself.
- `setup` leaves no open registration and no standard password.
- Questions: at most three on the first sheet. Everything with a sensible default goes under "Advanced".
- An update is offered only after our own test with this recipe: from the last version to the new one with real data. The catalogue is signed and can be updated without a new version of the app.

## Tested means

`pnpm recipe test <id>` on a real Docker host: install, health, `setup`, connector contract, dump, restore into an empty copy, update from the previous version, remove, nothing left. It runs for every recipe that changed, and for all once a week if a build server exists.

# Connectors

A connector is everything the app knows about one kind of service. Adding a service must not require a change outside its own folders, except one line in each of the two registries and its file in the catalogue.

## Contract

`apps/server/src/connectors/<id>/index.ts` exports one object. What exists is in `apps/server/src/connectors/contract.ts`, and that file counts: `id`, `accounts`, `areas`, `config`, `every` (how often it is asked, while somebody watches and otherwise), `health` (also gives the version, and that of our agent), `reads`, `actions`, `inside` (work inside of a machine that we made; only `core/renewing.ts` uses it) and `talk` (a model that somebody can talk to; the core keeps the chats, see below). The rest of this first sketch follows with the first connector that needs it:

```ts
export interface Connector<Config, Client> {
  id: string                       // 'proxmox'
  name: string                     // 'Proxmox VE', as the project writes it
  category: CategoryId             // docs/CATALOGUE.md, decides the group in the sidebar
  accounts: Array<'shared' | 'perPerson'>             // which modes it supports, first is the default
  areas: Area[]                    // for rights: id, label key, can it be narrowed to single objects
  supported: { min: string; testedWith: string[] }

  configSchema: z.ZodType<Config>  // non-secret settings
  credentialFields: CredentialField[]   // label key, help key, kind
  permissions: PermissionCheck[]   // each: id, label key, needed for, how to test

  detect(http: Http): Promise<Detected | null>        // product and version, without credential if possible
  createClient(ctx: ConnectionContext<Config>): Client
  health(client: Client): Promise<Health>             // must be one cheap call
  headline(client: Client): Promise<Reading | null>   // the one reading for Home
  search?(client: Client, query: string, signal: AbortSignal): Promise<SearchHit[]>
  polls: Poll<Client>[]            // name, interval while watched, interval otherwise, handler
  actions: Action<Client, any>[]   // see below
  settings?: SettingsSection<Client>[]                // settings of the service itself, shown in this app
  alerts?: AlertRule<Client>[]
  gives?: Offer<Client>[]          // what other apps can use, by kind: 'films', 'documents' (docs/TOGETHER.md)
  takes?: Intake<Client>[]         // what it can do with such things. The core connects the two
  routes?(app: FastifyInstance, ctx: RouteContext<Client>): void  // reads and streams
}

export interface Action<Client, Input> {
  id: string                       // 'guest.shutdown'
  area: string                     // for rights, with the id: '<app>:guest:shutdown'
  object?: (input: Input) => string                   // for rights on single objects
  input: z.ZodType<Input>
  level: 1 | 2 | 3 | 'nginx'       // docs/SECURITY.md section 7
  protectedCheck?: (input: Input) => string | null    // ID of the object that may be protected
  permission: string
  run(client: Client, input: Input, ctx: ActionContext): Promise<ActionResult>  // done, or a task to follow
}
```

Rules:

- On the web side `apps/web/src/services/<id>/index.ts` exports routes, widgets and search icons in the same way.
- Two addresses serve every app: `GET /api/apps/:id/reads/:read` and `POST /api/apps/:id/actions/:action` (`core/actions.ts`). A connector adds no routes of its own.
- A read says what it answers, and nothing else gets out. In an area where rights are given for single things it says which one it is about (`object`) or what is left of the answer for somebody who may see only some (`only`). Without either the server does not start.
- An action with `long` becomes a task: it goes on without a browser, and its lines are the log of the task.
- Some services work by themselves once told to, and give back a name for it. Such an action also has `follow`, which waits for that name, and `cancel`. After a restart of ours the task goes on waiting and does not begin again. `prepare` decides once what may not be decided twice (the number of a new machine), `undo` takes back what was begun, and `hidden` names the fields that nobody may read again, such as a password.
- `cutsOff` says whether an action would take away the way on which the person came, for example their own VPN device. It is asked before the confirmation counts, and the answer is `own_way`. `tells` marks an action that answers with something that is shown once: it is never logged and never kept.
- `levelFor` sets the level for one single thing: higher for a protected machine, lower for a test message among entries that otherwise need a question. `name` says what people call a thing, for the log and for typing it at level 3.
- `credentials` names what has to be typed in or handed over. What is typed in is tried out before it is kept.
- Every write goes through an `Action`. The core checks session, zone, right, level, confirmation token and protection, runs it, and writes the activity entry, also when it fails. A connector cannot skip this because it never sees the raw request.
- `takes` on a long action: it comes with a file. The file passes through to the service and never lies with us, neither in memory nor on the disk, so its size does not matter. It is level 1, because nobody can be asked in the middle of it; `check` runs before the first byte. The page sends it with `services/sending.ts` to `/api/apps/<app>/files/<action>`. If the service fails with it, nobody can try again from the task, because the file is not there any more.
- `tells: true` on a short action: its answer is a text that whoever asked sees once, for example a new key. It is neither kept nor logged, and `activity` only says that it happened.
- A read or an action with the sentence `forModel` is also a tool of the helper (`docs/HELPER.md`). It says in English and in one sentence what it does. The words that people see for it stand in `helper.did` and `helper.deeds` of the texts.
- `Http` is the core's client with pinned certificates, timeouts, size limits and credential removal. Connectors never create their own, and never use `fetch`.
- `health` is one cheap call. It ends without an error if the app is alive, and throws a `Problem` if not. The core (`core/apps.ts`) makes the state of it: `waiting`, `online`, `unreachable`, with the time and the reason. It asks again sooner after a failure. Three missed answers in a row make it `unreachable` and raise the alert `silent`, both at the same moment; another certificate does so at once, as `certificate`. One missed answer shows nowhere.
- An app that moves to another origin loses its confirmed certificate and its credentials: they were typed in for the old address.
- Connectors translate the service's data into the shared types in `packages/shared` (`Machine`, `Site`, `Document`, `Task`, `Reading` and so on). A service's field names never reach the browser.
- Lists return the object ID the rights are checked against. The core filters; a connector never decides who sees what.
- Unsupported version: connect anyway, show a notice that names the tested versions, and turn off only what fails.


## Consoles

A connector with `consoles` gives people something they can sit at: `screen` speaks VNC, `text` is a terminal. Its `open` connects to the service and translates whatever that one wraps around the bytes, so `core/consoles.ts` only passes them on. `POST /api/apps/<id>/consoles/<console>` checks the right like an action, writes the line for the activity log and gives a token. With it `GET /api/consoles/<token>` becomes a WebSocket, once, within 30 seconds and only for the same session (`docs/SECURITY.md` section 5). What is typed is never logged.

## Chats

A connector with `talk` only turns a question into the pieces of an answer. Everything else is in `core/chats.ts`, the same for every service: chats are kept in our database, belong to one person alone, and are never in the activity log. Admins do not see them either, not even while they look through somebody's eyes. The server writes the answer, not the page, so it goes on without a browser. `GET /api/chats/<id>/live` says what is written, beginning with everything so far. Talking to a model needs `use` for that model. Its `look` says whether a model can use tools and whether it runs somewhere else. Chats stay when their app is removed, and are there again when it comes back under the same ID.

## Tile

Any address, also of an app from the catalogue that has no connector yet. Checks every minute with `GET` (or every 5, 15 or 60), follows redirects on the same host, and treats an expected status (default 200 to 399, also 401 and 403, because a login page is alive) as online. A redirect to another host counts too: that is a sign-in somewhere else. Settings: name, address, category, expected status, interval, embed or link. Needs no code.

**Shown inside or in a new tab.** `POST /api/apps/check` reads `frame-ancestors` and `X-Frame-Options` of the page and says whether it allows it. Inside is proposed only when both addresses belong together (same scheme, same host or same domain), because browsers keep the sign-in cookies of foreign pages away. Everybody can choose otherwise. Which addresses may stand in a frame comes with the page as `frame-src`: a page that was open before the app was added loads itself once more.

## Simple connector

A YAML file. The app brings some along; an admin can add more under Settings, Add-ons (`docs/SECURITY.md` section 10). Built in phase 11, after the full connectors have shown what is really common. First sketch:

```yaml
id: example-service
name: Example service
category: monitoring
auth: { type: bearer }            # bearer, basic, header, query
health: { get: /api/health, expect: { status: 200 } }
headline: { get: /api/stats, value: $.jobs.failed, label: { en: Failed jobs, de: Fehlgeschlagene Jobs } }
pages:
  - title: { en: Jobs, de: Jobs }
    table:
      get: /api/jobs
      rows: $.items
      columns:
        - { field: name, label: { en: Name, de: Name } }
        - { field: updated_at, format: datetime, label: { en: Updated, de: Aktualisiert } }
      actions:
        - { id: retry, area: jobs, post: "/api/jobs/{id}/retry", level: 2, label: { en: Retry, de: Wiederholen } }
```

Limits: only the connection's own address, only the shared page types (table, detail, readings, chart, form), only levels 1 to 3 (deleting is at least 2), no scripts, no templates that can run code. JSON paths are a small, documented subset. An editor in the app checks the file while typing and shows the result against the real service.

## Apps without a usable API: bridges (D26)

The owner: "make them have a usable API". So where an app offers none, we build the missing piece. Go through this list from the top and take the first that works:

1. An official API, also if it is marked experimental. Pin the version and test it on connecting.
2. The app's own command line tool, run by the agent in the app's container with fixed arguments.
3. Its configuration files, read and written by the agent with the change procedure from `docs/AGENT.md`: backup, write, let the app check it, reload, probe, roll back.
4. The requests its own web interface makes. Only with recorded tests for the pinned version, because they change without notice.
5. Its database, **reading only**, through a user that cannot write. Never write into another program's database: it is the quickest way to destroy someone's data.
6. A missing function offered to the project itself as a contribution. Note it and ask the owner first, because it is public.

Every bridge has a page in `docs/bridges/<app>.md`: which way, why not a better one, what breaks on updates. It runs against each new version of the app before the recipe offers that version.

**Say plainly when it cannot be done well.** Reasons that count: the content is encrypted for the app only (Vaultwarden's vaults), the function is a live picture or sound that needs the app's own client, or only way 5 would allow a change. Then the original is embedded or linked, and the coverage list says why.

## Coverage

"Full functionality everywhere" (D09) needs a list, or it is a wish.

Before the first page of a service, write `docs/coverage/<id>.md`: open the original interface of a test installation and its documentation, and list **every** function it has, menu by menu. One line each: function, needed API call, state.

| State | Meaning |
|---|---|
| done | Works here, tested against the real service |
| next | Planned in this phase |
| missing | Planned later. Counts as open work |
| same | Another way into a function that has its own line, which is named |
| impossible | No API, or the API refuses it for our kind of credential. With proof |
| original only | Deliberately not here, with the owner's yes |

**Settings: nothing left out (D73).** Everything a person can configure in the app itself, they can configure here. For Ollama, Proxmox, WireGuard and NGINX without exception, later for every app.

- The list of settings comes from the app, not from memory: its API schema, its settings call, or the configuration options in its source at the installed version. A script writes them into the coverage file, one line per setting, and `pnpm check` fails when a line has no place in our pages and no reason. A new version of the app that brings a new setting shows up the same way.
- They look and work like our own settings: same rows, same words, saved and undone the same way, found by the search (`Ctrl K`). Common ones first, the rest under "Advanced", everything searchable. Each has one sentence that says what it does, its default, and "Back to default".
- Where a setting lives decides how it is changed: through the app's API; or in its configuration file or environment through the agent, with diff, test and a way back; or not at all, if the app only runs somewhere else and gives us no way in. Then the setting is still shown, with the reason and how to change that ("Let There Be needs its agent there"). Never a dead switch.
- A setting that needs a restart says so before it is saved.

A phase is done when nothing is left on `next`, and "missing" holds only what the phase in `docs/PHASES.md` allows. A script turns the files into data, and the app shows them under App settings, "Coverage", in both languages. `scripts/check-coverage.mjs` fails if a coverage file has a line without a state.

## Adding a full connector

Use the `let-there-be-service` skill. In short: service file, coverage list, fake, connector with contract tests, pages, visual check, test against the real service.

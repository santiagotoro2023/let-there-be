import { randomUUIDv7 } from 'node:crypto'
import {
  agentModules,
  type AgentModule,
  type App,
  type AppChange,
  type AppSettings,
  type CheckedAddress,
  type NewApp,
} from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import type { ConnectionContext, Connector } from '../connectors/contract.ts'
import { alertMutes, connections, credentials, grants } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import { openAlerts, raise, resolve } from './alerts.ts'
import type { Core } from './core.ts'
import { isWatched, publish } from './events.ts'
import { describeCredentials, openCredentials, saveCredentials } from './credentials.ts'
import { Http, lookAtCertificate, type HttpAnswer } from './http.ts'
import { may, mayGive, mayWithSome, seesApp, type Grant, type Rights } from './rights.ts'
import { pause, type Job } from './schedule.ts'
import type { Viewer } from './sessions.ts'
import { isNewer } from './updates.ts'
import { version as own } from './version.ts'

type Row = typeof connections.$inferSelect

/** What is known about an app right now. Only in memory: after a start everything is asked anew. */
interface Known {
  state: App['state']
  since: string | null
  problem: App['problem']
  /** What it says about itself. */
  version: string | null
  /** The version of our agent there. */
  agent: string | null
  failures: number
  /** In milliseconds. */
  nextAt: number
  asking: Promise<void> | undefined
  http: Http
}

/** One missed answer is no news. So many in a row change its state and raise an alert. */
const worrying = 3
const certificateProblems: readonly App['problem'][] = [
  'certificate_changed',
  'certificate_unknown',
]

/** Stored beside what the connector wants to know, but none of its business. */
const isEmbedded = ({ settings }: Row): boolean => settings.embed === true
const withoutEmbed = (settings: Row['settings']) =>
  Object.fromEntries(Object.entries(settings).filter(([name]) => name !== 'embed'))

/** Whether one entry of `frame-ancestors` means us. */
const allowsUs = (source: string, { origin, protocol, host, hostname }: URL): boolean => {
  const given = source.toLowerCase()
  if (given === '*' || given === protocol || given === origin || given === host) return true
  const wild = /^(?:https?:\/\/)?\*(\.[^:/]+)$/.exec(given)?.[1]
  return wild !== undefined && hostname.endsWith(wild)
}

/** Whether the headers of a page allow it to be shown inside ours. */
export function isEmbeddable({ headers }: Pick<HttpAnswer, 'headers'>, own: URL): boolean {
  const policy = headers['content-security-policy'] ?? ''
  const rules = [...policy.matchAll(/(?:^|[;,])\s*frame-ancestors([^;,]*)/gi)]
  // Several headers count together: each one has to agree. And browsers go by them, not by the
  // older one, if both are there.
  if (rules.length > 0) {
    return rules.every(([, sources = '']) =>
      sources.split(/\s+/).some((source) => source !== '' && allowsUs(source, own)),
    )
  }
  return headers['x-frame-options'] === undefined
}

/** A service that got another certificate shows the old one a little longer. Proxmox: 6 seconds. */
const changeoverMs = 20_000

type Reached = (signal: AbortSignal) => ConnectionContext<unknown>

/** The connected apps: what there is, who may see it, and whether it answers. */
export class Apps {
  readonly #core: Core
  readonly #connectors: ReadonlyMap<string, Connector>
  readonly #known = new Map<string, Known>()
  readonly #former = new Map<string, { fingerprint: string; until: number }>()

  readonly #version: string

  constructor(core: Core, connectors: readonly Connector[], version = own) {
    this.#core = core
    this.#version = version
    this.#connectors = new Map(connectors.map((connector) => [connector.id, connector]))
    this.#moveUp()
  }

  /** Connected when there was nothing but the tile for them, and since then we have learned more. */
  #moveUp(): void {
    const { db } = this.#core
    for (const row of db
      .select()
      .from(connections)
      .where(eq(connections.connector, 'tile'))
      .all()) {
      const connector = this.#connectorFor(row)
      if (connector === 'tile' || this.#connectors.get(connector)?.behindAgent) continue
      const settings = isEmbedded(row) ? { embed: true } : {}
      db.update(connections).set({ connector, settings }).where(eq(connections.id, row.id)).run()
    }
  }

  /** Asks every app whose turn it is. None waits for another. */
  readonly watch: Job = {
    id: 'apps',
    when: { every: () => 1000 },
    run: (_core, signal) => {
      const now = this.#core.now().getTime()
      for (const row of this.#core.db.select().from(connections).all()) {
        const known = this.#knownOf(row)
        if (!known.asking && known.nextAt <= now) void this.#ask(row, known, signal)
      }
    },
  }

  /** Until everything that is being asked has answered. */
  async settled(): Promise<void> {
    await Promise.all([...this.#known.values()].flatMap(({ asking }) => asking ?? []))
  }

  /** Waits for what is being asked, and lets go of every connection. */
  async stop(): Promise<void> {
    const all = [...this.#known.values()]
    this.#known.clear()
    await Promise.all(all.map(({ http }) => http.close()))
    await Promise.all(all.flatMap(({ asking }) => asking ?? []))
  }

  list({ rights }: Pick<Viewer, 'rights'>): App[] {
    return this.#core.db
      .select()
      .from(connections)
      .orderBy(connections.createdAt)
      .all()
      .filter(({ id }) => seesApp(rights, id))
      .map((row) => this.#describe(row, rights))
  }

  /**
   * What the browser may put into a frame for this person.
   * @param host Where they opened us. A page from there could reach into ours, whatever its port.
   */
  framesFor(viewer: Viewer | undefined, host: string | undefined): string[] {
    if (viewer?.session.stage !== 'full') return []
    const urls = this.list(viewer)
      .filter(({ embed }) => embed)
      .map(({ address }) => new URL(address))
    return [...new Set(urls.filter((url) => url.host !== host).map(({ origin }) => origin))]
  }

  /** Its name, if this person may change it. Who may not even see it does not learn that it exists. */
  nameFor({ rights }: Pick<Viewer, 'rights'>, id: string): string | undefined {
    return seesApp(rights, id) ? this.#find(id)?.name : undefined
  }

  settingsOf(viewer: Viewer, id: string): AppSettings {
    const row = this.#manageable(viewer, id)
    const { connector, fingerprint, settings } = row
    const byItself = this.#placeOf(row) !== null
    const kept = describeCredentials(this.#core, { connectionId: id, userId: null })
    const credentials = (this.#connectors.get(connector)?.credentials ?? [])
      .map((one) => ({ ...one, at: kept.find(({ field }) => field === one.id)?.changedAt ?? null }))
      // One that nobody can type in is not missing either.
      .filter(({ optional = false, at }) => !optional || at !== null)
      .map(({ id: field, secret, at: changedAt }) => ({ field, secret, changedAt }))
    const { agent: version } = this.#knownOf(row)
    const agent = version === null ? null : { version, isOld: this.#isOld(version), byItself }
    return { connector, fingerprint, settings: withoutEmbed(settings), credentials, agent }
  }

  /** What speaks with an app, if there is one with this ID. For whoever has checked who asks. */
  reach(id: string): { connector: Connector; name: string; context: Reached } | undefined {
    const row = this.#find(id)
    const connector = row && this.#connectors.get(row.connector)
    if (!connector) return undefined
    const context = (signal: AbortSignal) => this.#contextOf(row, this.#knownOf(row).http, signal)
    return { connector, name: row.name, context }
  }

  #contextOf(row: Row, http: Http, signal: AbortSignal): ConnectionContext<unknown> {
    return {
      ...{ http, address: new URL(row.address), config: withoutEmbed(row.settings), signal },
      credentials: openCredentials(this.#core, { connectionId: row.id, userId: null }),
      reissued: (old, fresh) => {
        const now = this.#find(row.id)
        if (!now?.fingerprint || now.fingerprint !== old) return
        this.#core.db
          .update(connections)
          .set({ fingerprint: fresh })
          .where(eq(connections.id, row.id))
          .run()
        this.#forget(row.id)
        this.#former.set(row.id, { fingerprint: old, until: Date.now() + changeoverMs })
      },
    }
  }

  /** Whether a right is about something that exists. */
  hasPlaceFor({ app, area, action, object }: Pick<Grant, 'app' | 'area' | 'action' | 'object'>) {
    const row = this.#find(app)
    if (!row) return false
    const isGeneral = ['see', 'use', 'manage'].includes(action)
    if (area === null) return isGeneral && object === null
    const found = this.#connectors.get(row.connector)?.areas.find(({ id }) => id === area)
    if (!found) return false
    return (isGeneral || found.actions.includes(action)) && (object === null || found.objects)
  }

  /** Looks at an address before it is added. */
  async check(typed: string, fingerprint?: string): Promise<CheckedAddress> {
    const given = /^https?:\/\//i.test(typed)
    // Nobody types "http://" to say that they want it. HTTPS first.
    const tries = given ? [typed] : [`https://${typed}`, `http://${typed}`]
    let problem: unknown
    for (const one of tries) {
      const url = URL.parse(one)
      if (!url?.hostname || url.username || url.password) throw new Problem('invalid')
      url.hash = ''
      try {
        return await this.#look(url, fingerprint)
      } catch (error) {
        problem ??= error
      }
    }
    throw problem
  }

  async #look(url: URL, fingerprint?: string): Promise<CheckedAddress> {
    const { allowLocal, origin } = this.#core
    const secure = url.protocol === 'https:'
    const seen = secure ? await lookAtCertificate(url, allowLocal) : null
    const certificate = seen && {
      ...{ fingerprint: seen.fingerprint, subject: seen.subject },
      ...{ validTo: seen.validTo, trusted: seen.trusted },
    }
    const address = url.href
    const pinned = certificate && !certificate.trusted
    if (pinned && certificate.fingerprint !== fingerprint) {
      return { address, certificate, embeddable: null }
    }
    const http = new Http({ base: url, allowLocal, ...(pinned && { fingerprint }) })
    try {
      const answer = await http.send(url)
      // A secure page shows nothing insecure, and nothing from its own address.
      const fits = (secure || origin.protocol === 'http:') && url.origin !== origin.origin
      return { address, certificate, embeddable: fits && isEmbeddable(answer, origin) }
    } catch (error) {
      if (!(error instanceof Problem) || error.body.detail !== 'other_host') throw error
      return { address, certificate, embeddable: false }
    } finally {
      await http.close()
    }
  }

  /** Under which ID it will be known: `jellyfin`, and `jellyfin-2` for the next one. */
  idFor({ entry, name }: Pick<NewApp, 'entry' | 'name'>): string {
    const plain = name
      .normalize('NFKD')
      .replaceAll(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[a-z\d]+/g)
    const wish = (entry ?? plain?.join('-') ?? 'app').slice(0, 50)
    let id = wish
    for (let count = 2; this.#find(id); count += 1) id = `${wish}-${String(count)}`
    return id
  }

  /** The machine that an app runs on was made by us. */
  standsOn(id: string, machine: Row['machine']): void {
    this.#core.db.update(connections).set({ machine }).where(eq(connections.id, id)).run()
  }

  /** Those whose agent is from before, on machines that we get into. */
  oldAgents(): { app: string; name: string; module: AgentModule; host: string; machine: string }[] {
    return this.#core.db
      .select()
      .from(connections)
      .all()
      .flatMap((row) => {
        const module = agentModules.find((one) => one === row.connector)
        const place = this.#placeOf(row)
        if (!module || !place || !this.#isOld(this.#knownOf(row).agent)) return []
        return [{ app: row.id, name: row.name, module, host: place.host, machine: place.id }]
      })
  }

  /** Which version of our agent answers there right now. */
  async askAgent(id: string, signal: AbortSignal): Promise<string | undefined> {
    const reached = this.reach(id)
    const { agent } = (await reached?.connector.health(reached.context(signal))) ?? {}
    const known = this.#known.get(id)
    // So that nobody hears of the old one any more.
    if (known) Object.assign(known, { agent: agent ?? null, nextAt: 0 })
    return agent
  }

  #isOld(agent: string | null): boolean {
    return agent !== null && isNewer(this.#version, agent)
  }

  /** Where its machine is, if we still get to that. */
  #placeOf({ machine }: Row): Row['machine'] {
    const host = machine && this.#find(machine.host)
    return host && this.#connectors.get(host.connector)?.inside ? machine : null
  }

  /**
   * Adds something that has introduced itself. If it is known at this address, it gets its new
   * credentials and stays what it is. It has to answer with them first.
   */
  async adopt(viewer: Viewer | 'console', entry: NewApp): Promise<string> {
    const { address, fingerprint, credentials: given = {} } = entry
    const connector = this.#connectors.get(this.#connectorFor(entry))
    await this.tryOut(entry)
    const { db } = this.#core
    const known = db.select().from(connections).where(eq(connections.address, address)).get()
    if (!known) return this.add(viewer, entry)
    if (known.connector !== connector?.id) {
      throw new Problem('conflict', { detail: 'address_taken' })
    }
    this.change(viewer, known.id, { fingerprint, credentials: given })
    return known.id
  }

  /** Asks it something with the key that was given, before anything is kept. */
  async tryOut(entry: NewApp): Promise<void> {
    const { address, fingerprint, credentials: given = {} } = entry
    const connector = this.#connectors.get(this.#connectorFor(entry))
    const http = new Http({
      ...{ base: new URL(address), allowLocal: this.#core.allowLocal },
      ...(fingerprint && { fingerprint }),
    })
    try {
      await connector?.health({
        ...{ http, address: new URL(address), config: {}, credentials: given },
        signal: AbortSignal.timeout(20_000),
        // Nothing is kept yet that could change.
        reissued: () => undefined,
      })
    } finally {
      await http.close()
    }
  }

  add(viewer: Viewer | 'console', entry: NewApp): string {
    const { db, now } = this.#core
    this.#mayStandAt(entry.address, entry.embed)
    const id = this.idFor(entry)
    const right = { app: id, area: null, action: 'use', object: null, effect: 'allow' } as const
    if (viewer !== 'console' && !mayGive(viewer.rights, right)) throw new Problem('forbidden')
    db.transaction((tx) => {
      tx.insert(connections)
        .values({
          ...{ id, connector: this.#connectorFor(entry), name: entry.name, entry: entry.entry },
          ...{ category: entry.category, address: entry.address, fingerprint: entry.fingerprint },
          ...{ accounts: 'shared', settings: { embed: entry.embed } },
          createdAt: now().toISOString(),
        })
        .run()
      const holders = [
        ...entry.roleIds.map((roleId) => ({ roleId })),
        ...entry.groupIds.map((groupId) => ({ groupId })),
      ]
      for (const holder of holders) {
        tx.insert(grants)
          .values({ id: randomUUIDv7(), ...holder, ...right })
          .run()
      }
    })
    this.#keep(id, entry.credentials)
    this.#tell()
    return id
  }

  change(viewer: Viewer | 'console', id: string, change: AppChange): void {
    const row = viewer === 'console' ? this.#find(id) : this.#manageable(viewer, id)
    if (!row) throw new Problem('not_found')
    const { address = row.address, embed = isEmbedded(row), name, category } = change
    this.#mayStandAt(address, embed, id)
    // Another address is another certificate. The old one must not vouch for it.
    const moved = new URL(address).origin !== new URL(row.address).origin
    const { fingerprint = moved ? null : row.fingerprint } = change
    const wanted = this.#connectors
      .get(row.connector)
      ?.config.safeParse(change.settings ?? withoutEmbed(row.settings))
    if (!wanted?.success) throw new Problem('invalid', { detail: 'settings' })
    const settings = { ...(wanted.data as Row['settings']), embed }
    this.#core.db
      .update(connections)
      .set({ address, fingerprint, settings, ...(name && { name }), ...(category && { category }) })
      .where(eq(connections.id, id))
      .run()
    if (moved) {
      // They were typed in for the old address. Sent to another one they would be given away.
      this.#core.db.delete(credentials).where(eq(credentials.connectionId, id)).run()
    }
    this.#keep(id, change.credentials)
    const isAnother = address !== row.address || fingerprint !== row.fingerprint
    if (isAnother || change.settings || change.credentials) {
      this.#forget(id)
    }
    this.#tell()
  }

  #keep(id: string, values: NewApp['credentials']): void {
    if (!values) return
    const fields = this.#connectors.get(this.#find(id)?.connector ?? '')?.credentials ?? []
    if (Object.keys(values).some((name) => !fields.some((field) => field.id === name))) {
      throw new Problem('invalid', { detail: 'credentials' })
    }
    saveCredentials(this.#core, { connectionId: id, userId: null }, values)
  }

  /** Nothing of it stays, except for what the activity log says. */
  remove(viewer: Viewer, id: string): void {
    this.#manageable(viewer, id)
    this.#forget(id)
    resolve(this.#core, `app:${id}`)
    this.#core.db.transaction((tx) => {
      // Otherwise the next app with this ID would be open to the same people.
      tx.delete(grants).where(eq(grants.app, id)).run()
      tx.delete(alertMutes)
        .where(eq(alertMutes.key, `app:${id}`))
        .run()
      tx.delete(connections).where(eq(connections.id, id)).run()
    })
    this.#tell()
  }

  /** One that is made for it, or the one that fits every web app. */
  #connectorFor({ entry }: Pick<NewApp, 'entry'>): string {
    return entry !== null && this.#connectors.has(entry) ? entry : 'tile'
  }

  #find(id: string): Row | undefined {
    return this.#core.db.select().from(connections).where(eq(connections.id, id)).get()
  }

  #manageable({ rights }: Viewer, id: string): Row {
    const row = this.#find(id)
    if (!row || !seesApp(rights, id)) throw new Problem('not_found')
    if (!may(rights, { app: id, area: '', need: 'manage' })) throw new Problem('forbidden')
    return row
  }

  #mayStandAt(address: string, embed: boolean, self?: string): void {
    const url = new URL(address)
    const { origin } = this.#core
    if (url.username || url.password) throw new Problem('invalid', { detail: 'address' })
    if (embed && url.origin === origin.origin) {
      throw new Problem('invalid', { detail: 'own_address' })
    }
    // Browsers show nothing insecure inside a secure page.
    if (embed && url.protocol === 'http:' && origin.protocol === 'https:') {
      throw new Problem('invalid', { detail: 'insecure' })
    }
    const same = eq(connections.address, address)
    const other = this.#core.db.select().from(connections).where(same).get()
    if (other && other.id !== self) throw new Problem('conflict', { detail: 'address_taken' })
  }

  /** To everybody: whoever may no longer see it has to hear of it too. It says nothing about which. */
  #tell(): void {
    // Without the app in which its model runs, there is no helper either.
    publish(this.#core, ['/apps', '/session'], () => true)
  }

  #knownOf(row: Row): Known {
    const { id, address, fingerprint } = row
    const known = this.#known.get(id)
    if (known) return known
    const http = new Http({
      ...{ base: new URL(address), allowLocal: this.#core.allowLocal },
      ...(fingerprint && { fingerprint, former: this.#former.get(id) }),
    })
    const fresh: Known = {
      ...{ state: 'waiting', since: null, problem: null, version: null, failures: 0, nextAt: 0 },
      ...{ asking: undefined, agent: null, http },
    }
    this.#known.set(id, fresh)
    return fresh
  }

  /** Begins anew. An open alert stays until it has answered. */
  #forget(id: string): void {
    const known = this.#known.get(id)
    this.#known.delete(id)
    this.#former.delete(id)
    void known?.http.close()
  }

  #describe(row: Row, rights: Rights): App {
    const { id, name, entry, category, address, connector } = row
    const { state, since, problem, version } = this.#knownOf(row)
    const embed = isEmbedded(row)
    const { actions: all = [], consoles = [] } = this.#connectors.get(connector) ?? {}
    const actions = [...all, ...consoles].filter(({ id: action, area, need }) =>
      mayWithSome(rights, { app: id, area, need, action }),
    )
    const talk = this.#connectors.get(connector)?.talk
    const mayTalk = talk && mayWithSome(rights, { app: id, area: talk.area, need: 'use' })
    const web = talk?.web
    const mayWeb = web && mayTalk && mayWithSome(rights, { app: id, area: web.area, need: 'use' })
    return {
      ...{ id, name, entry, category, address, embed, connector, version, state, since, problem },
      actions: [
        ...actions.map((action) => action.id),
        ...(mayTalk ? ['talk'] : []),
        ...(mayWeb ? ['web'] : []),
      ],
    }
  }

  async #ask(row: Row, known: Known, signal: AbortSignal): Promise<void> {
    const connector = this.#connectors.get(row.connector)
    const asking = (async () => {
      if (!connector) throw new Problem('unsupported_version')
      const limit = AbortSignal.any([signal, AbortSignal.timeout(20_000)])
      return connector.health(this.#contextOf(row, known.http, limit))
    })()
    known.asking = asking.then(
      () => undefined,
      () => undefined,
    )
    let problem: App['problem'] = null
    let version: string | null = null
    try {
      const health = await asking
      version = health?.version ?? null
      known.agent = health?.agent ?? null
      // Where we get in ourselves, it is renewed without anybody (`renewing.ts`).
      const isLeft = this.#isOld(known.agent) && !this.#placeOf(row)
      this.#troubled(row, [
        ...(health?.troubles ?? []),
        ...(isLeft ? [{ kind: 'agent_old', thing: row.name }] : []),
      ])
    } catch (error) {
      if (error instanceof Problem) problem = error.body.code
      else {
        problem = 'internal'
        if (!signal.aborted) this.#core.log.error({ err: error, app: row.id }, 'could not ask')
      }
    }
    known.asking = undefined
    // Meanwhile stopped, changed or removed: this answer is about something that is no more.
    if (signal.aborted || this.#known.get(row.id) !== known) return
    this.#note(row, known, { problem, version }, connector)
  }

  /** Says what somebody should look at although the app works, until it is over. */
  #troubled({ id: app }: Row, troubles: readonly { kind: string; thing: string }[]): void {
    const own = `trouble:${app}:`
    const now = new Map(troubles.map((one) => [`${own}${one.kind}:${one.thing}`, one]))
    for (const key of openAlerts(this.#core, own)) if (!now.has(key)) resolve(this.#core, key)
    for (const [key, { kind, thing }] of now) raise(this.#core, { key, kind, app, thing })
  }

  #note(
    row: Row,
    known: Known,
    { problem: found, version }: Pick<App, 'problem' | 'version'>,
    connector: Connector | undefined,
  ): void {
    const core = this.#core
    const now = core.now()
    known.failures = found ? known.failures + 1 : 0
    const { watched, otherwise } = connector?.every(withoutEmbed(row.settings)) ?? {
      watched: 60,
      otherwise: 60,
    }
    const wait = found
      ? pause(known.failures, false)
      : (isWatched(core) ? watched : otherwise) * 1000
    known.nextAt = now.getTime() + wait

    const key = `app:${row.id}`
    const certificate = certificateProblems.includes(found)
    // Another certificate is never an accident of the network: say so at once.
    if (found && !certificate && known.failures < worrying) return
    if (!found) resolve(core, key)
    else {
      const kind = certificate ? 'certificate' : 'silent'
      raise(core, { key, kind, app: row.id, thing: row.name })
    }
    const state = found ? 'unreachable' : 'online'
    const isSame = found !== null || version === known.version
    if (state === known.state && found === known.problem && isSame) return
    // While it is silent, the last one it had still counts.
    if (!found) known.version = version
    if (state !== known.state) known.since = now.toISOString()
    Object.assign(known, { state, problem: found })
    publish(core, ['/apps'], ({ rights }) => seesApp(rights, row.id))
  }
}

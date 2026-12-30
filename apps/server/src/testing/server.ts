import { randomBytes, randomUUIDv7 } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type { Socket } from 'node:net'
import { join } from 'node:path'
import { brand, confirmationHeader, type Confirmation } from '@let-there-be/shared'
import type { FastifyInstance, InjectOptions } from 'fastify'
import { Secret, TOTP } from 'otpauth'
import { z } from 'zod'
import { connector, type Connector } from '../connectors/contract.ts'
import { connectors as own } from '../connectors/index.ts'
import { Actions, longAction } from '../core/actions.ts'
import { Apps } from '../core/apps.ts'
import { Helper } from '../core/helper.ts'
import { Hosts } from '../core/hosts.ts'
import { placeAgent } from '../core/placing.ts'
import { renewAgent, renewing } from '../core/renewing.ts'
import { version as ownVersion } from '../core/version.ts'
import { Chats } from '../core/chats.ts'
import { Consoles } from '../core/consoles.ts'
import { backupTask } from '../core/backup.ts'
import type { Core } from '../core/core.ts'
import { openKeys } from '../core/keys.ts'
import { hashPassword } from '../core/passwords.ts'
import type { Wish } from '../core/restore.ts'
import { Tasks, type TaskKind } from '../core/tasks.ts'
import { openDatabase } from '../db/open.ts'
import { connections, users } from '../db/schema.ts'
import { createApp, type AppOptions } from '../http/app.ts'
import type { Restorer } from '../http/routes/backups.ts'
import { Updates } from '../core/updates.ts'
import { createLog } from '../log.ts'

export const origin = 'https://home.example.com'
export const goodPassword = 'violet-lamp-on-the-roof'

export interface Answer {
  status: number
  body: unknown
  headers: Record<string, unknown>
}

/** A browser: keeps cookies and sends what our own page sends. */
export class Browser {
  readonly cookies = new Map<string, string>()
  readonly #app: FastifyInstance
  address: string
  /** Where it has opened the page. */
  readonly origin: string
  /** Comes through this one, which says for whom: the only way in from the internet. */
  proxy: string | undefined
  /** Extra headers. */
  headers: Record<string, string> = {}

  constructor(app: FastifyInstance, address = '10.0.0.20', at = origin) {
    this.origin = at
    this.#app = app
    this.address = address
  }

  async #send(
    method: InjectOptions['method'],
    url: string,
    payload?: object,
    more: Record<string, string> = {},
  ): Promise<Answer> {
    const answer = await this.#app.inject({
      method: method ?? 'GET',
      url,
      remoteAddress: this.proxy ?? this.address,
      headers: {
        host: new URL(this.origin).host,
        origin: this.origin,
        'x-requested-with': brand.id,
        'user-agent': 'Test browser',
        ...(this.proxy && { 'x-forwarded-for': this.address }),
        cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        ...this.headers,
        ...more,
      },
      ...(payload && { payload }),
    })
    for (const { name, value, maxAge } of answer.cookies) {
      if (maxAge === 0) this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
    const isJson = String(answer.headers['content-type']).startsWith('application/json')
    const body: unknown = !answer.body
      ? undefined
      : isJson
        ? JSON.parse(answer.body)
        : answer.rawPayload
    return { status: answer.statusCode, body, headers: answer.headers }
  }

  get = (url: string) => this.#send('GET', url)
  post = (url: string, body: object = {}) => this.#send('POST', url, body)
  /** A file as it is. */
  send = (url: string, file: Buffer) =>
    this.#send('POST', url, file, { 'content-type': 'application/octet-stream' })
  /** One of any size, which passes through. */
  pass = (url: string, file: Buffer) =>
    this.#send('POST', url, file, { 'content-type': 'application/x-passing-through' })
  patch = (url: string, body: object) => this.#send('PATCH', url, body)
  delete = (url: string) => this.#send('DELETE', url)

  /** As a page does it after its dialog. Stops where the server does. */
  confirmed = async (
    { action, object, typed }: Confirmation,
    method: 'POST' | 'PATCH' | 'DELETE',
    url: string,
    body?: object,
  ): Promise<Answer> => {
    const asked = await this.post('/api/confirmations', { action, object, typed })
    if (asked.status !== 200) return asked
    const { token } = asked.body as { token: string }
    return this.#send(method, url, body, { [confirmationHeader]: token })
  }
}

export interface TestServer {
  app: FastifyInstance
  core: Core
  tasks: Tasks
  apps: Apps
  /** What renews the agents, once a minute in the real one. */
  renew: () => void
  chats: Chats
  helper: Helper
  /** What somebody wanted to restore. Here it is only written down. */
  restored: readonly Wish[]
  logged: () => string
  setupCode: () => string
  /** Lets time pass. */
  wait: (time: { seconds?: number; minutes?: number; hours?: number; days?: number }) => void
  browser: (address?: string) => Browser
  close: () => Promise<void>
}

/** @param options.real Real time and real addresses, for tests against real programs. */
export async function startTestServer({
  real = false,
  taskKinds = [],
  connectors = own,
  hostPort,
  place,
  version = ownVersion,
  at = origin,
  ...options
}: Partial<Pick<AppOptions, 'trustedProxies' | 'web'>> & {
  real?: boolean
  taskKinds?: readonly TaskKind<unknown>[]
  connectors?: readonly Connector[]
  /** Where a host answers that connects itself. */
  hostPort?: number
  /** How it gets into a machine that it has made. */
  place?: Parameters<typeof placeAgent>[2]
  /** Which version of Let There Be this is. */
  version?: string
  /** Where it can be reached. */
  at?: string
} = {}): Promise<TestServer> {
  const dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  const start = Date.parse('2026-12-29T10:00:00.000Z')
  let waited = 0
  const lines: string[] = []
  const db = await openDatabase({
    file: join(dir, 'let-there-be.db'),
    migrations: join(import.meta.dirname, '../../migrations'),
    backupDir: join(dir, 'backup'),
  })
  const core: Core = {
    db,
    vault: openKeys(db, [randomBytes(32)]).vault,
    log: createLog({ write: (line) => void lines.push(line) }, 'debug'),
    origin: new URL(at),
    uploadsDir: join(dir, 'uploads'),
    backupDir: join(dir, 'backup'),
    now: () => new Date((real ? Date.now() : start) + waited),
    allowLocal: !real,
  }
  const apps = new Apps(core, connectors, version)
  const long = longAction(apps)
  const hosts = new Hosts(core, apps, hostPort)
  const placing = placeAgent(apps, hosts, place)
  const renewal = renewAgent(apps, hosts, place)
  const tasks = new Tasks(core, [backupTask, long, placing, renewal, ...taskKinds])
  const actions = new Actions(core, apps, tasks, long)
  const helper = new Helper(core, apps, actions)
  const chats = new Chats(core, apps, helper)
  const consoles = new Consoles(core, apps)
  const restored: Wish[] = []
  const restorer: Restorer = {
    prepare: (wish) => {
      restored.push(wish)
      return Promise.resolve()
    },
    restart: () => undefined,
  }
  const app = await createApp({
    ...{
      core,
      tasks,
      apps,
      actions,
      chats,
      consoles,
      helper,
      hosts,
      placing,
      restorer,
      updates: new Updates(core),
      trustedProxies: [],
      strict: true,
    },
    ...options,
  })
  const logged = () => lines.join('')
  return {
    app,
    core,
    ...{ tasks, apps, chats, helper, restored },
    renew: () =>
      void renewing(apps, tasks, renewal, version).run(core, AbortSignal.timeout(10_000)),
    logged,
    setupCode: () => /setup code: (\w{8})/.exec(logged())?.[1] ?? '',
    wait: ({ seconds = 0, minutes = 0, hours = 0, days = 0 }) => {
      waited += (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000
    },
    browser: (address) => new Browser(app, address, at),
    close: async () => {
      consoles.close()
      await Promise.all([app.close(), tasks.stop(), apps.stop(), chats.close()])
      db.$client.close()
      rmSync(dir, { recursive: true })
    },
  }
}

/** A service with parts that rights can be given for. Always well. */
export const machines: Connector = connector({
  id: 'machines',
  accounts: ['shared'],
  areas: [{ id: 'guest', objects: true, actions: ['delete'] }],
  config: z.strictObject({}),
  every: () => ({ watched: 10, otherwise: 60 }),
  health: () => Promise.resolve(undefined),
})

/** An app that is already connected. */
export function addConnection(
  { core }: Pick<TestServer, 'core'>,
  { id, ...more }: Partial<typeof connections.$inferInsert> & { id: string },
): void {
  core.db
    .insert(connections)
    .values({
      ...{ id, name: id, connector: 'tile', address: `https://${id}.example.com/` },
      ...{ accounts: 'shared', settings: {}, createdAt: core.now().toISOString() },
      ...more,
    })
    .run()
}

/** Something that goes on for as long as the page is open, and what it has said so far. */
// The test says what it expects to hear.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export async function openStream<Message>(
  { app }: Pick<TestServer, 'app'>,
  browser: Browser,
  url: string,
  headers: Record<string, string> = {},
) {
  const heard: Message[] = []
  const answer = await app.inject({
    url,
    remoteAddress: browser.address,
    payloadAsStream: true,
    headers: {
      accept: 'text/event-stream',
      cookie: [...browser.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      ...headers,
    },
  })
  let raw = ''
  const page = {
    heard,
    status: answer.statusCode,
    headers: answer.headers,
    ended: false,
    raw: () => raw,
    close: () => answer.stream().destroy(),
  }
  answer.stream().on('data', (part: Buffer) => {
    raw += part.toString()
    for (const [, line = ''] of part.toString().matchAll(/^data: (.*)$/gm)) {
      heard.push(JSON.parse(line) as Message)
    }
  })
  answer.stream().on('close', () => {
    page.ended = true
  })
  return page
}

/** Looks into a console that was opened, as the page does. */
export async function sitAt(
  { app }: Pick<TestServer, 'app'>,
  browser: Browser,
  token: string,
  /** The page that asks. */
  from = browser.origin,
) {
  let said = ''
  let closed: number | undefined
  const socket = await app.injectWS(
    `/api/consoles/${token}`,
    {
      // It says from where they come, as in every other request here. Nothing else is asked of it.
      // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
      socket: { remoteAddress: browser.address } as Socket,
      headers: {
        host: new URL(browser.origin).host,
        origin: from,
        cookie: [...browser.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      },
    },
    {
      onInit: (own) => {
        own.on('message', (data: Buffer) => {
          said += data.toString('latin1')
        })
        own.on('close', (code) => {
          closed = code
        })
      },
    },
  )
  return { socket, said: () => said, closed: () => closed }
}

/** Deletes somebody, with their name typed as the dialog demands. */
export const removePerson = (browser: Browser, id: string, name: string) =>
  browser.confirmed(
    { action: 'person.remove', object: id, typed: name },
    'DELETE',
    `/api/people/${id}`,
  )

/** The app on the phone. */
export class Phone {
  readonly #totp: TOTP
  readonly #core: Core

  constructor(core: Core, key: string) {
    this.#core = core
    this.#totp = new TOTP({ secret: Secret.fromBase32(key) })
  }

  code = (secondsAway = 0): string =>
    this.#totp.generate({ timestamp: this.#core.now().getTime() + secondsAway * 1000 })
}

/** Somebody who already exists, by default without administration and so without a second factor. */
export async function addPerson({ core }: TestServer, displayName = 'Anna', roleId = 'member') {
  const id = randomUUIDv7()
  core.db
    .insert(users)
    .values({
      id,
      name: displayName.toLowerCase(),
      displayName,
      passwordHash: await hashPassword(goodPassword),
      roleId,
      createdAt: core.now().toISOString(),
    })
    .run()
  return id
}

export const signIn = (browser: Browser, name = 'Anna', password = goodPassword) =>
  browser.post('/api/session', { name, password })

/** The app looks at its own address. In a test it finds nobody there, and asks nobody outside. */
export const stayHere = ({ core }: TestServer): void => {
  core.origin = new URL('https://localhost:1')
}

/** Goes through the first steps of the wizard: the owner, with an app on the phone. */
export async function setUpOwner(server: TestServer, name = 'Marco') {
  const browser = server.browser()
  await browser.post('/api/setup/code', { code: server.setupCode() })
  await browser.post('/api/setup/owner', { name, password: goodPassword, language: 'en' })
  const { body: app } = await browser.post('/api/me/app')
  const phone = new Phone(server.core, (app as { key: string }).key)
  await browser.post('/api/me/app/code', { code: phone.code() })
  const { body } = await browser.post('/api/me/recovery-codes')
  await browser.post('/api/me/enrolled')
  // The code of this half minute is used up.
  server.wait({ seconds: 60 })
  return { browser, phone, recoveryCodes: (body as { codes: string[] }).codes }
}

/** An admin with a second factor. That it is demanded is tested elsewhere. */
export async function addAdmin(server: TestServer, name = 'Ada') {
  const id = await addPerson(server, name, 'admin')
  const browser = server.browser()
  await signIn(browser, name)
  const { body } = await browser.post('/api/me/app')
  const phone = new Phone(server.core, (body as { key: string }).key)
  await browser.post('/api/me/app/code', { code: phone.code() })
  await browser.post('/api/me/recovery-codes')
  await browser.post('/api/me/enrolled')
  return { id, browser }
}

import { spawn } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { startNginx } from '../fakes/nginx/index.ts'
import { startProxmox } from '../fakes/proxmox/index.ts'
import type { NewApp } from '../packages/shared/src/index.ts'
import { openNeighbour } from './neighbour.ts'

const root = join(import.meta.dirname, '..')
/** Built by tests/build.ts, with the pages under /dev in it. */
export const builtPages = join(root, 'apps/web/node_modules/.cache/e2e')
export const goodPassword = 'violet-lamp-on-the-roof'

/** The app on the phone (RFC 6238). The server takes each code once, also the next one. */
export function codeOf(key: string, stepsAway = 0): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = Array.from(key, (one) => letters.indexOf(one).toString(2).padStart(5, '0')).join('')
  const secret = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepsAway))
  const hash = createHmac('sha1', secret).update(counter).digest()
  const number = hash.readUInt32BE((hash.at(-1) ?? 0) & 15) & 0x7fffffff
  return String(number % 1_000_000).padStart(6, '0')
}

/** Somebody at a browser of their own, without the pages. */
export class Client {
  readonly #cookies = new Map<string, string>()
  readonly address: string

  constructor(address: string) {
    this.address = address
  }

  /** @param body A file goes as it is, everything else as JSON. */
  async #send<Reply>(method: string, path: string, body?: object): Promise<Reply> {
    const isFile = body instanceof Blob
    const answer = await fetch(`${this.address}/api${path}`, {
      method,
      headers: {
        origin: this.address,
        'x-requested-with': 'let-there-be',
        'user-agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
        cookie: [...this.#cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        ...(body && { 'content-type': isFile ? 'application/octet-stream' : 'application/json' }),
      },
      ...(body && { body: isFile ? body : JSON.stringify(body) }),
    })
    for (const line of answer.headers.getSetCookie()) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(line) ?? []
      if (value) this.#cookies.set(name, value)
      else this.#cookies.delete(name)
    }
    if (!answer.ok) throw new Error(`${method} ${path}: ${await answer.text()}`)
    return (await answer.json()) as Reply
  }

  get = <Reply>(path: string) => this.#send<Reply>('GET', path)
  post = <Reply>(path: string, body: object = {}) => this.#send<Reply>('POST', path, body)
  patch = <Reply>(path: string, body: object) => this.#send<Reply>('PATCH', path, body)

  /** Connects the app on the phone and finishes the second factor. Gives back its key. */
  async addApp(): Promise<string> {
    const { key } = await this.post<{ key: string }>('/me/app')
    await this.post('/me/app/code', { code: codeOf(key) })
    await this.post('/me/recovery-codes')
    await this.post('/me/enrolled')
    return key
  }

  /** For a browser that is signed in like this. */
  state = () => ({
    cookies: [...this.#cookies].map(([name, value]) => ({
      name,
      value,
      domain: 'localhost',
      path: '/',
      expires: -1,
      httpOnly: true,
      secure: false,
      sameSite: 'Strict' as const,
    })),
    origins: [],
  })
}

export interface Resident {
  id: string
  name: string
  client: Client
  /** Of the authenticator app, if they have one. */
  key: string | undefined
}

/** Connects an app that runs at this address. Without more, only admins see it. */
export const connect = async (
  { client }: Resident,
  app: Pick<NewApp, 'name' | 'address'> & Partial<NewApp>,
): Promise<string> => {
  const rest = { entry: null, category: 'other', fingerprint: null, embed: false }
  const { id } = await client.post<{ id: string }>('/apps', {
    ...{ ...rest, roleIds: [], groupIds: [] },
    ...app,
  })
  return id
}

export interface House {
  address: string
  setupCode: string
  /** Signs up the owner. */
  setUp: (name?: string) => Promise<Resident>
  /** Invites somebody and accepts for them. */
  add: (
    owner: Resident,
    name: string,
    options?: { roleId?: string; groupIds?: readonly string[]; app?: boolean; toured?: boolean },
  ) => Promise<Resident>
  /** As if everybody had signed in long ago, so that changes ask for it again. */
  forgetProofs: () => void
  /** As in an update or a power cut. */
  stop: () => Promise<void>
  startAgain: () => Promise<void>
  /** The machine it runs on, as `deploy/update.sh` behaves, and the place with the releases. */
  machine: {
    release: (version: string) => void
    says: (state: 'running' | 'failed', version: string, problem?: string) => void
    /** What the app has asked for. The machine takes it away. */
    takeRequest: () => string | undefined
  }
  close: () => Promise<void>
}

/** A server of its own with a fresh database. Nobody has an account yet. */
export async function openHouse(web = builtPages): Promise<House> {
  const dir = mkdtempSync(join(tmpdir(), 'let-there-be-e2e-'))
  /** Starts it, at the same address as before if it ran already. */
  const run = async (port?: string) => {
    const file = join(import.meta.dirname, 'house-server.ts')
    const server = spawn(process.execPath, [file, dir, web, ...(port ? [port] : [])], {
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const ended = new Promise((done) => server.once('exit', done))
    let logged = ''
    const started = await new Promise<{ address: string; setupCode: string }>((done, failed) => {
      server.stdout.setEncoding('utf8').on('data', (text: string) => {
        logged += text
        const setupCode = /setup code: (\w{8})/.exec(logged)?.[1] ?? ''
        const address = /"address":"([^"]+)"[^\n]*"started"/.exec(logged)?.[1]
        if (address) done({ address, setupCode })
      })
      void ended.then(() => {
        failed(new Error(`The server did not start:\n${logged}`))
      })
    })
    const stop = async () => {
      server.kill()
      await ended
    }
    return { ...started, stop }
  }
  let running = await run()
  const { address, setupCode } = running
  const me = async (client: Client) =>
    (await client.get<{ me: { id: string; displayName: string } }>('/session')).me

  return {
    address,
    setupCode,
    setUp: async (name = 'Marco') => {
      const client = new Client(address)
      await client.post('/setup/code', { code: setupCode })
      await client.post('/setup/owner', { name, password: goodPassword, language: 'en' })
      const key = await client.addApp()
      await client.post('/me/toured')
      return { id: (await me(client)).id, name, client, key }
    },
    add: async (
      owner,
      name,
      { roleId = 'member', groupIds = [], app = false, toured = true } = {},
    ) => {
      const { link } = await owner.client.post<{ link: string }>('/invitations', {
        displayName: name,
        roleId,
        groupIds,
      })
      const client = new Client(address)
      await client.post('/invitation/accept', {
        token: new URL(link).hash.slice(1),
        name,
        password: goodPassword,
        language: 'en',
      })
      const key = app ? await client.addApp() : undefined
      // Otherwise the tour lies over every page.
      if (toured) await client.post('/me/toured')
      return { id: (await me(client)).id, name, client, key }
    },
    forgetProofs: () => {
      const db = new DatabaseSync(join(dir, 'let-there-be.db'))
      db.exec(`update sessions set proven_at = '2026-01-01T00:00:00.000Z'`)
      db.close()
    },
    stop: () => running.stop(),
    startAgain: async () => {
      running = await run(new URL(address).port)
    },
    machine: {
      release: (version) => {
        const release = {
          tag_name: `v${version}`,
          html_url: `https://github.com/santiagotoro2023/let-there-be/releases/tag/v${version}`,
          published_at: '2026-12-28T21:30:17Z',
        }
        writeFileSync(join(dir, 'release.json'), JSON.stringify(release))
      },
      says: (state, version, problem = '') => {
        const said = { state, version, problem, at: new Date().toISOString() }
        writeFileSync(join(dir, 'updates/status.json'), JSON.stringify(said))
      },
      takeRequest: () => {
        const file = join(dir, 'request/version')
        if (!existsSync(file)) return undefined
        const version = readFileSync(file, 'utf8')
        rmSync(file)
        return version
      },
    },
    close: async () => {
      await running.stop()
      rmSync(dir, { recursive: true })
    },
  }
}

/**
 * The four people that most tests need: Marco owns it, Luca helps, Anna is family, Nina a guest.
 * And four apps: films for everybody, documents for the family, the rest for admins.
 */
export async function openFamily(web?: string) {
  const house = await openHouse(web)
  const marco = await house.setUp('Marco')
  const { id: family } = await marco.client.post<{ id: string }>('/groups', { name: 'Family' })
  const luca = await house.add(marco, 'Luca', { roleId: 'admin', app: true })
  const anna = await house.add(marco, 'Anna', { groupIds: [family] })
  const nina = await house.add(marco, 'Nina', { roleId: 'guest' })
  const [neighbour, proxmox, nginx] = await Promise.all([
    openNeighbour(),
    startProxmox(),
    startNginx(),
  ])
  const { address, credentials } = proxmox
  const apps: [string, string, NewApp['category'], Partial<NewApp>][] = [
    ['proxmox', 'Proxmox', 'machines', { address: address.href, credentials }],
    [
      'nginx',
      'NGINX',
      'sites',
      { address: nginx.address.href, credentials: { secret: nginx.secret } },
    ],
    ['paperless', 'Paperless-ngx', 'documents', { groupIds: [family] }],
    ['jellyfin', 'Jellyfin', 'media', { roleIds: ['member', 'guest'] }],
  ]
  for (const [entry, name, category, own] of apps) {
    await connect(marco, { entry, name, category, address: neighbour.at(entry), ...own })
  }
  const close = async () => {
    await house.close()
    neighbour.close()
    await Promise.all([proxmox.close(), nginx.close()])
  }
  return { ...house, close, family, marco, luca, anna, nina, neighbour }
}
export type Family = Awaited<ReturnType<typeof openFamily>>

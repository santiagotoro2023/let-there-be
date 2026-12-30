import { createServer, type Server } from 'node:https'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, X509Certificate } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import type {
  ActivityEntry,
  AlertsView,
  App,
  AppSettings,
  HostCard,
  Machine,
  Pairing,
  Task,
  TaskDetails,
} from '@let-there-be/shared'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { connections, credentials } from '../db/schema.ts'
import { version } from '../core/version.ts'
import {
  addConnection,
  setUpOwner,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'
import { saveCredentials } from '../core/credentials.ts'
import type { OpenShell, Shell } from '../core/shell.ts'
import { startProxmox, type FakeProxmox } from '../../../../fakes/proxmox/index.ts'
import { certificateFor } from './certificate.ts'

let server: TestServer
let owner: Browser
let host: Server
let port: number
let dir: string
let fingerprint: string
/** What the host was asked with, and what it says to it. */
let keys: (string | undefined)[]
let knows: boolean
/** Which version our agent says it is. */
let agentVersion: string
/** The machine that was made, as somebody finds it who goes in. */
let goIn: Shell['run'] | undefined
let ways: Parameters<OpenShell>[0][]

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-host-'))
  const own = await certificateFor('127.0.0.1', dir)
  fingerprint = new X509Certificate(own.cert).fingerprint256
  host = createServer(own, (request, answer) => {
    keys.push(request.headers.authorization)
    answer.statusCode = knows ? 200 : 401
    const status = { version: agentVersion, modules: ['wireguard', 'ollama'], machine: 'vpn' }
    const proxmox = { data: { version: '9.3.1', release: '9.3' } }
    const known: Record<string, unknown> = {
      '/v1/status': status,
      '/v1/ollama/api/version': { version: '0.40.26' },
    }
    answer.end(JSON.stringify(known[request.url ?? ''] ?? proxmox))
  })
  await new Promise<void>((resolve) => host.listen(0, '127.0.0.1', resolve))
  ;({ port } = host.address() as AddressInfo)
})
afterAll(() => {
  host.close()
  rmSync(dir, { recursive: true })
})
beforeEach(async () => {
  keys = []
  knows = true
  agentVersion = '0.0.0'
  goIn = undefined
  // The real one always listens on 8006, and that may be taken on the machine that tests.
  server = await startTestServer({
    hostPort: port,
    place: {
      open: (way) => {
        ways.push(way)
        return Promise.resolve({
          run: (command, options) => goIn?.(command, options) ?? Promise.resolve(''),
          close: () => Promise.resolve(),
        })
      },
      taken: (address) => Promise.resolve(address === '10.77.0.9'),
      every: 1,
    },
  })
  ways = []
  owner = (await setUpOwner(server)).browser
})
afterEach(() => server.close())

const begin = async (scope = 'own') =>
  (await owner.post('/api/hosts/pairings', { scope })).body as Pairing
const codeOf = ({ line }: Pairing) => /pairings\/([\w-]+)\/script/.exec(line)?.[1] ?? ''
const report = (more: object = {}) => ({
  ...{ token: 'let-there-be@pve!ab12cd34', secret: 'the-secret-of-the-host', fingerprint },
  ...{ version: '9.3.1', node: 'pve1', scope: 'own', addresses: ['127.0.0.1'], ...more },
})
/** Has no session, as a shell. */
const shell = () => server.browser('127.0.0.1')

describe('SECURITY 12: one line connects a host', () => {
  it('gives the script to whoever has the line, with what it needs to know', async () => {
    const pairing = await begin()
    expect(pairing.line).toMatch(/^bash -c "\$\(curl -fsS https:\/\/home\.example\.com\/api\//)
    const { body, headers } = await shell().get(`/api/hosts/pairings/${codeOf(pairing)}/script`)
    expect(headers['content-type']).toMatch(/^text\/plain/)
    const script = String(body)
    expect(script).toMatch(/^#!\/usr\/bin\/env bash\nscope='own'\npin=''\nname='[\da-f]{8}'\n/)
    expect(script).toContain(`report_to='https://home.example.com/api/hosts/pairings/`)
    const { body: other } = await shell().get('/api/hosts/pairings/guessed/script')
    expect(String(other)).toMatch(
      /^#!\/usr\/bin\/env bash\necho 'This line was used already.*\nexit 1\n$/,
    )
  })

  it('connects it, keeps the key to itself, and says who did it', async () => {
    const pairing = await begin()
    const answer = await shell().post(`/api/hosts/pairings/${codeOf(pairing)}`, report())
    expect(answer).toMatchObject({ status: 200, body: {} })
    expect(keys[0]).toBe('PVEAPIToken=let-there-be@pve!ab12cd34=the-secret-of-the-host')
    const { body } = await owner.get(`/api/hosts/pairings/${pairing.id}`)
    expect(body).toMatchObject({ app: 'proxmox' })
    const { apps } = (await owner.get('/api/apps')).body as { apps: App[] }
    expect(apps[0]).toMatchObject({
      connector: 'proxmox',
      address: `https://127.0.0.1:${String(port)}/`,
    })
    const { body: settings } = await owner.get('/api/apps/proxmox/settings')
    expect(settings).toMatchObject({
      credentials: [{ field: 'token' }, { field: 'secret', secret: true }],
    })
    expect(JSON.stringify([apps, settings, server.logged()])).not.toContain('the-secret')
    const stored = server.core.db.select().from(credentials).all()
    expect(stored.map(({ sealed }) => sealed.toString())).not.toContain('the-secret')
    const { entries } = (await owner.get('/api/activity')).body as { entries: ActivityEntry[] }
    expect(entries[0]).toMatchObject({
      kind: 'host.connected',
      thing: 'pve1',
      person: { name: 'Marco' },
    })
  })

  it('works once, and only while the admin is signed in', async () => {
    const used = await begin()
    await shell().post(`/api/hosts/pairings/${codeOf(used)}`, report())
    const again = await shell().post(`/api/hosts/pairings/${codeOf(used)}`, report())
    expect(again.status).toBe(404)
    const left = await begin()
    await owner.delete('/api/session')
    const late = await shell().post(`/api/hosts/pairings/${codeOf(left)}`, report())
    expect(late.body).toEqual({ code: 'signed_out' })
  })

  it('is over after half an hour', async () => {
    const old = await begin()
    server.wait({ minutes: 31 })
    expect((await shell().post(`/api/hosts/pairings/${codeOf(old)}`, report())).status).toBe(404)
  })

  it('believes only a host that it reaches itself, with that certificate and that key', async () => {
    const pairing = await begin()
    const url = `/api/hosts/pairings/${codeOf(pairing)}`
    const other = fingerprint.replace(/^../, fingerprint.startsWith('00') ? '11' : '00')
    expect((await shell().post(url, report({ fingerprint: other }))).body).toMatchObject({
      ...{ code: 'unreachable', detail: 'host' },
    })
    knows = false
    expect((await shell().post(url, report())).body).toMatchObject({ code: 'credential_rejected' })
    expect((await owner.get('/api/apps')).body).toEqual({ apps: [] })
    // Nothing is lost: the same line works once what was wrong is right.
    knows = true
    expect((await shell().post(url, report())).status).toBe(200)
  })

  it('gives a host that is known already its new key, and no second place', async () => {
    for (const secret of ['first-secret', 'second-secret']) {
      const pairing = await begin()
      await shell().post(`/api/hosts/pairings/${codeOf(pairing)}`, report({ secret }))
    }
    const { apps } = (await owner.get('/api/apps')).body as { apps: App[] }
    expect(apps).toHaveLength(1)
    expect(keys.at(-1)).toContain('second-secret')
  })
})

describe('a machine with our agent', () => {
  const vpn = async () =>
    (await owner.post('/api/hosts/pairings', { module: 'wireguard' })).body as Pairing
  const agentReport = () => ({
    ...{ secret: 'the-secret-of-the-agent', fingerprint, version: '0.0.0' },
    ...{ module: 'wireguard', machine: 'vpn', addresses: ['127.0.0.1'] },
  })

  it('gets the script with what the program has to be, and the program', async () => {
    const pairing = await vpn()
    expect(pairing.line).toMatch(/^\$\(command -v sudo\) bash -c "\$\(curl/)
    const url = `/api/hosts/pairings/${codeOf(pairing)}`
    const { body } = await shell().get(`${url}/script`)
    expect(String(body)).toMatch(/^#!.*\nmodule='wireguard'\nsum_amd64='[\da-f]{64}'\nsum_arm64='/)
    for (const [arch, status] of Object.entries({ amd64: 200, arm64: 200, riscv64: 400 })) {
      expect((await shell().get(`${url}/agent-${arch}`)).status).toBe(status)
    }
    expect((await shell().get('/api/hosts/pairings/guessed/agent-amd64')).status).toBe(404)
  })

  it('becomes an app with the key it has made', async () => {
    const pairing = await vpn()
    const url = `/api/hosts/pairings/${codeOf(pairing)}`
    // Somebody who asked for a VPN does not get a Proxmox.
    expect((await shell().post(url, report())).body).toMatchObject({ code: 'invalid' })
    expect((await shell().post(url, agentReport())).status).toBe(200)
    expect(keys.at(-1)).toBe('Bearer the-secret-of-the-agent')
    const { apps } = (await owner.get('/api/apps')).body as { apps: App[] }
    expect(apps).toMatchObject([{ id: 'wireguard', name: 'WireGuard', connector: 'wireguard' }])
  })
})

describe('a small machine of its own for the agent', () => {
  let proxmox: FakeProxmox
  beforeEach(async () => {
    proxmox = await startProxmox()
    server.tasks.start()
    addConnection(server, {
      ...{ id: 'proxmox', connector: 'proxmox', address: proxmox.address.href },
    })
    const place = { connectionId: 'proxmox', userId: null }
    saveCredentials(server.core, place, proxmox.credentials)
  })
  afterEach(() => proxmox.close())

  const wish = (more: object = {}) => ({
    ...{
      host: 'proxmox',
      module: 'wireguard',
      name: 'vpn',
      node: 'let-there-be-test',
      bridge: 'vmbr0',
    },
    ...{ storage: 'local-lvm', address: '10.77.0.250/24', gateway: '10.77.0.1', ...more },
  })
  const place = async (more?: object) => {
    const { body } = await owner.post('/api/hosts/places', wish(more))
    const { task } = body as { task: string }
    expect(body).toEqual({ task: expect.any(String) as string })
    return vi.waitFor(async () => {
      const found = (await owner.get(`/api/tasks/${task}`)).body as TaskDetails
      if (found.state === 'running') throw new Error('still running')
      return found
    }, 10_000)
  }
  const machines = async () =>
    ((await owner.get('/api/apps/proxmox/reads/machines')).body as { machines: Machine[] }).machines
  const said = () => ({
    ...{ secret: 'the-secret-of-the-agent', fingerprint, version: '0.0.0' },
    ...{ module: 'wireguard', machine: 'vpn', addresses: ['127.0.0.1'] },
  })

  it('makes it, goes in once, connects what is there, and leaves no way in', async () => {
    const commands: string[] = []
    goIn = (command) => {
      commands.push(command)
      if (command.includes('boot_id')) return Promise.resolve('')
      return Promise.resolve(command.startsWith('sudo cat') ? JSON.stringify(said()) : 'x86_64\n')
    }
    expect(await place()).toMatchObject({ state: 'done', thing: 'vpn' })
    expect(ways).toMatchObject([{ address: '10.77.0.250', user: 'debian' }])
    expect(ways[0]?.key).toContain('PRIVATE KEY')
    expect(commands.at(-1)).toMatch(/rm -f ~\/\.ssh\/authorized_keys$/)
    expect(await machines()).toMatchObject([{ name: 'vpn', state: 'running' }])
    const { apps } = (await owner.get('/api/apps')).body as { apps: App[] }
    expect(apps.map(({ id }) => id)).toContain('wireguard')
    const { entries } = (await owner.get('/api/activity')).body as { entries: ActivityEntry[] }
    expect(entries[0]).toMatchObject({ kind: 'host.connected', person: { name: 'Marco' } })
    // Neither the key of the machine nor that of the agent lies where somebody could read it.
    const kept = JSON.stringify(server.core.db.$client.prepare('select * from tasks').all())
    expect(kept).not.toMatch(/PRIVATE KEY|the-secret/)
    // And nobody has the key any more, not even sealed.
    expect(kept).toContain(String.raw`\"sealed\":\"\"`)
  })

  it('makes one for Ollama as large as wished, with the graphics card, and starts it again', async () => {
    let starts = 0
    goIn = (command) => {
      if (command.includes('systemctl reboot')) starts += 1
      if (command.startsWith('sudo cat')) {
        return Promise.resolve(JSON.stringify({ ...said(), module: 'ollama', machine: 'ollama' }))
      }
      // Its number is another one after each start.
      return Promise.resolve(command.includes('boot_id') ? `boot-${String(starts)}` : 'x86_64\n')
    }
    const { cards } = (await owner.get('/api/apps/proxmox/reads/cards')).body as {
      cards: HostCard[]
    }
    const free = cards.find(({ mapping, machines: held }) => mapping !== null && held.length === 0)
    expect(free?.mapping).toEqual(expect.any(String))
    const size = { cores: 2, memory: 4096, disk: 40 }
    const wanted = { ...{ module: 'ollama', name: 'ollama', size }, card: free?.mapping }
    const done = await place(wanted)
    expect(done, JSON.stringify(done.problem)).toMatchObject({ state: 'done' })
    expect(starts).toBe(1)
    expect(await machines()).toMatchObject([{ name: 'ollama', state: 'running', cores: 2 }])
    const { cards: now } = (await owner.get('/api/apps/proxmox/reads/cards')).body as {
      cards: HostCard[]
    }
    expect(now.find(({ mapping }) => mapping === free?.mapping)?.machines).toMatchObject([
      { name: 'ollama' },
    ])
    const { apps } = (await owner.get('/api/apps')).body as { apps: App[] }
    expect(apps.find(({ id }) => id === 'ollama')).toMatchObject({ category: 'ai' })
  })

  it('takes the machine away again if it cannot be used', async () => {
    goIn = (command) =>
      command.startsWith('sudo bash')
        ? Promise.reject(new Error('no network'))
        : Promise.resolve('')
    const failed = await place()
    expect(failed.state).toBe('failed')
    expect(await machines()).toHaveLength(1)
    await owner.confirmed(
      { action: 'task.undo', object: failed.id },
      'DELETE',
      `/api/tasks/${failed.id}`,
    )
    await vi.waitFor(async () => {
      expect(await machines()).toEqual([])
    }, 10_000)
  })

  describe('its agent, after an update of Let There Be', () => {
    const settings = async () =>
      ((await owner.get('/api/apps/wireguard/settings')).body as AppSettings).agent
    const renewed = () =>
      vi.waitFor(async () => {
        const { tasks } = (await owner.get('/api/tasks')).body as { tasks: Task[] }
        const found = tasks.filter(({ kind }) => kind === 'host.renew')
        if (found.some(({ state }) => state === 'running' || state === 'waiting')) {
          throw new Error('still running')
        }
        return found
      }, 10_000)
    const look = async () => {
      server.wait({ minutes: 5 })
      await server.apps.watch.run(server.core, AbortSignal.timeout(10_000))
      await server.apps.settled()
    }
    beforeEach(async () => {
      goIn = (command) =>
        Promise.resolve(command.startsWith('sudo cat') ? JSON.stringify(said()) : '')
      expect(await place()).toMatchObject({ state: 'done' })
      await look()
    })

    it('is renewed by itself, in our machine and with our program', async () => {
      const commands: string[] = []
      proxmox.inside = ({ name }, [, , script = '']) => {
        expect(name).toBe('vpn')
        commands.push(script)
        if (script.includes('uname')) return 'x86_64\n'
        if (script.startsWith('systemd-run')) agentVersion = version
        if (script.includes('/ended 2>')) return '0\n'
        return script.includes('/log;') ? 'Installing the agent\n' : ''
      }
      expect(await settings()).toEqual({ version: '0.0.0', isOld: true, byItself: true })
      server.renew()
      expect(await renewed()).toMatchObject([{ state: 'done', app: 'wireguard' }])
      expect(await settings()).toEqual({ version, isOld: false, byItself: true })
      const file = (name: string) =>
        gunzipSync(
          Buffer.concat(
            [...proxmox.written].filter(([at]) => at.includes(name)).map(([, bytes]) => bytes),
          ),
        )
      const sum = createHash('sha256').update(file('agent.gz')).digest('hex')
      const script = file('install.gz').toString()
      expect(script).toContain(`sum_amd64='${sum}'`)
      expect(script).toContain("renew='yes'")
      expect(commands.at(-1)).toContain('rm -rf /run/let-there-be-renew')
      const { entries } = (await owner.get('/api/activity')).body as { entries: ActivityEntry[] }
      expect(entries[0]).toMatchObject({ kind: 'host.renewed', app: 'wireguard' })
      // Nothing is left to do.
      await look()
      server.renew()
      expect(await renewed()).toHaveLength(1)
    })

    it('says so once if it does not work, and does not try for ever', async () => {
      proxmox.inside = (_machine, [, , script = '']) => {
        if (script.includes('/ended 2>')) return '1\n'
        return script.includes('/log;') ? 'The new agent does not start.\n' : 'x86_64\n'
      }
      server.renew()
      expect(await renewed()).toMatchObject([
        { state: 'failed', problem: { code: 'refused', detail: 'install_failed' } },
      ])
      server.renew()
      expect(await renewed()).toHaveLength(1)
      const { open } = (await owner.get('/api/alerts')).body as AlertsView
      expect(open.map(({ kind }) => kind)).toEqual(['task_failed'])
    })

    it('is left to people where we do not get in', async () => {
      server.core.db.update(connections).set({ machine: null }).run()
      await look()
      expect(await settings()).toEqual({ version: '0.0.0', isOld: true, byItself: false })
      server.renew()
      expect(await renewed()).toEqual([])
      const { open } = (await owner.get('/api/alerts')).body as AlertsView
      expect(open).toMatchObject([{ kind: 'agent_old', app: 'wireguard' }])
    })

    it('touches nothing that we have not made', async () => {
      proxmox.add({ id: '900', name: 'somebody-elses', status: 'running', pool: undefined })
      server.core.db
        .update(connections)
        .set({ machine: { host: 'proxmox', id: '900' } })
        .where(eq(connections.id, 'wireguard'))
        .run()
      proxmox.mayAll = true
      proxmox.inside = () => {
        throw new Error('it went in')
      }
      server.renew()
      expect(await renewed()).toMatchObject([
        { state: 'failed', problem: { code: 'forbidden', detail: 'not_ours' } },
      ])
    })
  })

  it('does not take an address that somebody has', async () => {
    expect(await place({ address: '10.77.0.9/24' })).toMatchObject({
      ...{ state: 'failed', problem: { code: 'conflict', detail: 'address_used' } },
    })
    expect(await machines()).toEqual([])
  })
})

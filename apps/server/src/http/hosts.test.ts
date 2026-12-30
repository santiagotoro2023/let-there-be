import { createServer, type Server } from 'node:https'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { X509Certificate } from 'node:crypto'
import type { ActivityEntry, App, Pairing } from '@let-there-be/shared'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { credentials } from '../db/schema.ts'
import { setUpOwner, startTestServer, type Browser, type TestServer } from '../testing/server.ts'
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

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-host-'))
  const own = await certificateFor('127.0.0.1', dir)
  fingerprint = new X509Certificate(own.cert).fingerprint256
  host = createServer(own, (request, answer) => {
    keys.push(request.headers.authorization)
    answer.statusCode = knows ? 200 : 401
    const status = { version: '0.0.0', modules: ['wireguard'], machine: 'vpn' }
    const proxmox = { data: { version: '9.3.1', release: '9.3' } }
    answer.end(JSON.stringify(request.url === '/v1/status' ? status : proxmox))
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
  // The real one always listens on 8006, and that may be taken on the machine that tests.
  server = await startTestServer({ hostPort: port })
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

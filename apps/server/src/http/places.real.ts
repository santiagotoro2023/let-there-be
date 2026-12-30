import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer, get } from 'node:http'
import { connect as plainly } from 'node:net'
import { join } from 'node:path'
import { connect } from 'node:tls'
import { gzipSync } from 'node:zlib'
import type {
  App,
  AppSettings,
  HostCard,
  HostNetwork,
  LanguageModel,
  Machine,
  OllamaServer,
  Task,
  TaskDetails,
  VpnServer,
  WebCertificates,
  WebPreview,
  WebServer,
} from '@let-there-be/shared'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { lookAtCertificate } from '../core/http.ts'
import { version } from '../core/version.ts'
import { setUpOwner, startTestServer, type Browser, type TestServer } from '../testing/server.ts'

// From nothing to a device in the VPN, on the Proxmox of the test lab (scripts/testlab/up.sh). Needs
// `scripts/build-agent.sh` before, and the image that scripts/test-agent.sh makes.
const root = join(import.meta.dirname, '../../../..')
const lab = 'let-there-be-test'
const shell = (line: string) =>
  execFileSync('bash', [join(root, 'scripts/testlab/shell.sh'), line], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
    .toString()
    .trim()

let server: TestServer
let owner: Browser
beforeAll(async () => {
  expect(shell('hostname')).toBe(lab)
  server = await startTestServer({ real: true })
  server.tasks.start()
  owner = (await setUpOwner(server)).browser
  const [token = '', secret = ''] = readFileSync(join(root, '.testlab/explore.token'), 'utf8')
    .trim()
    .split('=')
  const address = 'https://172.30.77.10:8006/'
  const { fingerprint } = await lookAtCertificate(new URL(address))
  const { status } = await owner.post('/api/apps', {
    ...{ name: 'Proxmox', entry: 'proxmox', category: 'machines', address, fingerprint },
    ...{ embed: false, roleIds: [], groupIds: [], credentials: { token, secret } },
  })
  expect(status).toBe(200)
})
afterAll(() => server.close())

const read = async (app: string, what: string) =>
  (await owner.get(`/api/apps/${app}/reads/${what}`)).body
const machine = async (wanted: string) =>
  ((await read('proxmox', 'machines')) as { machines: Machine[] }).machines.find(
    ({ name }) => name === wanted,
  )
const over = (task: string) =>
  vi.waitFor(
    async () => {
      const found = (await owner.get(`/api/tasks/${task}`)).body as TaskDetails
      if (found.state === 'running') throw new Error('still running')
      return found
    },
    { timeout: 1_500_000, interval: 3000 },
  )
/** Asks for a machine at a free address, and waits until it is one of the apps. */
async function place(name: string, more: object) {
  const { networks } = (await read('proxmox', 'images')) as { networks: HostNetwork[] }
  const { address: network, gateway, name: bridge, node } = networks[0] ?? {}
  const free = await owner.post('/api/hosts/free-address', { network, gateway })
  const { address } = free.body as { address: string }
  const { body } = await owner.post('/api/hosts/places', {
    ...{ host: 'proxmox', name, node, bridge, gateway, storage: 'local-lvm' },
    ...{ address: `${address}/24`, ...more },
  })
  const done = await over((body as { task: string }).task)
  expect(done, JSON.stringify(done.log.slice(-15))).toMatchObject({ state: 'done' })
  const { apps } = (await owner.get('/api/apps')).body as { apps: App[] }
  expect(apps.find(({ id }) => id === (more as { module: string }).module)?.address).toContain(
    address,
  )
  return address
}
/** The host's name was checked above, and only what this test has made goes. */
async function remove(name: string) {
  const id = (await machine(name))?.id
  if (id) shell(`qm stop ${id}; qm destroy ${id} --purge`)
}

/** Puts an agent there that says it is from before. */
async function makeOld(id: string) {
  const go = 'go build -trimpath -ldflags "-X main.version=0.0.1" -o /tmp/old . && cat /tmp/old'
  const image = 'golang:1.27.5-trixie'
  const old = execFileSync(
    'docker',
    [
      ...['run', '--rm', '-v', `${join(root, 'agent')}:/agent:ro`, '-w', '/agent'],
      ...['-e', 'CGO_ENABLED=0', '-e', 'GOFLAGS=-buildvcs=false', image, 'sh', '-c', go],
    ],
    { maxBuffer: 64 * 1024 ** 2 },
  )
  const host = server.apps.reach('proxmox')
  const signal = AbortSignal.timeout(120_000)
  const inside = host?.connector.inside
  if (!host || !inside) throw new Error('there is no way in')
  const run = (line: string) => inside.run(host.context(signal), id, ['/bin/sh', '-c', line])
  await inside.write(host.context(signal), id, '/run/old.gz', gzipSync(old))
  await run(
    'cat /run/old.gz.* | gunzip >/run/old && install -m 755 /run/old /usr/local/bin/let-there-be-agent && rm /run/old* && systemctl restart let-there-be-agent && sleep 2',
  )
}
async function lookAgain() {
  server.wait({ minutes: 5 })
  await server.apps.watch.run(server.core, AbortSignal.timeout(20_000))
  await server.apps.settled()
}
const agentOf = async (app: string) =>
  ((await owner.get(`/api/apps/${app}/settings`)).body as AppSettings).agent

it('makes a machine, and a device reaches it through the VPN', { timeout: 900_000 }, async () => {
  expect(await machine('vpn')).toBeUndefined()
  try {
    const address = await place('vpn', { module: 'wireguard' })
    const { digest } = (await read('wireguard', 'server')) as VpnServer
    const act = async (action: string, input: object) => {
      const answer = await owner.post(`/api/apps/wireguard/actions/${action}`, input)
      expect(answer).toMatchObject({ status: 200 })
      return answer.body as { told?: string }
    }
    await act('server.advice', { digest, endpoint: address, dns: [], routes: ['10.0.0.0/8'] })
    const { told } = await act('device.add', {
      ...{ name: 'phone', person: '', on: true, addresses: [], networks: [], keepalive: 0 },
      reach: { kind: 'everything', places: [] },
    })
    const { addresses } = (await read('wireguard', 'server')) as VpnServer
    const inside = addresses[0]?.split('/')[0] ?? ''
    const client = `exec 2>&1; umask 077; mkdir -p /etc/wireguard; cat >/etc/wireguard/phone.conf; wg-quick up phone && ping -c 3 -W 5 ${inside}`
    const phone = spawnSync(
      'docker',
      [
        ...['run', '--rm', '-i', '--network', 'let-there-be-testlab', '--cap-add', 'NET_ADMIN'],
        ...['let-there-be-agent-test', 'sh', '-c', client],
      ],
      { input: told },
    )
    expect(phone.stdout.toString()).toContain('3 received')
    // Nobody else gets in the way we came.
    const id = (await machine('vpn'))?.id ?? ''
    expect(shell(`qm guest exec ${id} -- ls -A /home/debian/.ssh`)).not.toContain('authorized_keys')

    // An agent from before is renewed by itself, and the VPN stays what it was.
    const before = (await read('wireguard', 'server')) as VpnServer
    await makeOld(id)
    await lookAgain()
    expect(await agentOf('wireguard')).toEqual({ version: '0.0.1', isOld: true, byItself: true })
    server.renew()
    const { tasks } = (await owner.get('/api/tasks')).body as { tasks: Task[] }
    const renewal = tasks.find(({ kind }) => kind === 'host.renew')
    const done = await over(renewal?.id ?? '')
    expect(done, JSON.stringify(done.log.slice(-15))).toMatchObject({ state: 'done' })
    expect(await agentOf('wireguard')).toEqual({ version, isOld: false, byItself: true })
    const after = (await read('wireguard', 'server')) as VpnServer
    expect(after.digest).toBe(before.digest)
    expect(shell(`qm guest exec ${id} -- ls /run`)).not.toContain('let-there-be-renew')
  } finally {
    await remove('vpn')
  }
})

it('makes a machine with Ollama, which only we can reach', { timeout: 1_700_000 }, async () => {
  expect(await machine('ollama')).toBeUndefined()
  const act = async (action: string, input: object) => {
    const deed = { action: `ollama.${action}`, object: 'ollama/server' }
    const url = `/api/apps/ollama/actions/${action}`
    const answer =
      action === 'server.change'
        ? await owner.confirmed(deed, 'POST', url, input)
        : await owner.post(url, input)
    expect(answer).toMatchObject({ status: 200 })
    return over((answer.body as { task: string }).task)
  }
  const ours = async () => ((await read('ollama', 'server')) as OllamaServer).ours
  try {
    const size = { cores: 4, memory: 3072, disk: 20 }
    // The lab has a second one, which no system can compute with. It is about handing it over.
    const { cards } = (await read('proxmox', 'cards')) as { cards: HostCard[] }
    const card = cards.find((one) => one.mapping !== null && one.machines.length === 0)?.mapping
    expect(card).toEqual(expect.any(String))
    const address = await place('ollama', { module: 'ollama', size, card })
    const id = (await machine('ollama'))?.id ?? ''
    expect(shell(`qm config ${id}`)).toMatch(new RegExp(`hostpci0: .*mapping=${String(card)}`))
    // It has no login, so nobody else may get to it.
    await expect(fetch(`http://${address}:11434/api/version`)).rejects.toThrow()

    const name = 'qwen3:0.6b'
    expect(await act('model.download', { name })).toMatchObject({ state: 'done' })
    expect(await act('model.load', { name })).toMatchObject({ state: 'done' })
    const { models } = (await read('ollama', 'models')) as { models: LanguageModel[] }
    expect(models).toMatchObject([{ name, loaded: expect.any(Object) as object }])
    const tried = await owner.post('/api/apps/ollama/reads/try', {
      ...{ name, text: 'Hello', raw: false, length: 8 },
    })
    expect(tried).toMatchObject({ status: 200 })

    const before = await ours()
    expect(before).toMatchObject({ running: true, cards: [] })
    const settings = { ...before?.settings, OLLAMA_KEEP_ALIVE: '30m', OLLAMA_ORIGINS: 'http://a b' }
    const changed = await act('server.change', { digest: before?.digest, settings })
    expect(changed, JSON.stringify(changed)).toMatchObject({ state: 'done' })
    const now = await ours()
    expect(now?.settings).toEqual(settings)
    // A folder that it cannot write to: it does not start, and goes back.
    const wrong = { digest: now?.digest, settings: { OLLAMA_MODELS: '/proc/nowhere' } }
    expect(await act('server.change', wrong)).toMatchObject({ problem: { code: 'refused' } })
    expect((await ours())?.settings).toEqual(settings)
    const { lines } = (await read('ollama', 'log')) as { lines: string[] }
    expect(lines.length).toBeGreaterThan(10)
  } finally {
    await remove('ollama')
  }
})

/** What somebody gets who opens this name in the browser: the status, or that nobody answers. */
const visit = (address: string, name: string) =>
  new Promise<number | string>((resolve) => {
    get({ host: address, headers: { host: name }, timeout: 20_000 }, (answer) => {
      answer.resume()
      resolve(answer.statusCode ?? 0)
    }).on('error', ({ message }) => {
      resolve(message)
    })
  })

/** The names in the certificate that this machine shows for a name, and who signed it. */
const shown = (address: string, name: string) =>
  new Promise<string>((resolve, reject) => {
    // The authority is one for tests, which nobody trusts.
    const to = connect({ host: address, port: 443, servername: name, rejectUnauthorized: false })
    to.once('secureConnect', () => {
      const { subjectaltname = '', issuer } = to.getPeerCertificate()
      to.end()
      resolve(`${subjectaltname} from ${String(issuer.CN)}`)
    }).once('error', reject)
  })

const docker = (...words: string[]) => execFileSync('docker', words).toString()
/**
 * An authority of our own beside the lab, and a DNS that answers every name with the address of the machine
 * with NGINX. Its way in is guarded by a password.
 */
async function startAuthority(address: string) {
  const [name, place] = ['let-there-be-authority', '172.30.77.240']
  const settings = JSON.stringify({
    pebble: {
      ...{ listenAddress: '0.0.0.0:14000', managementListenAddress: '0.0.0.0:15000' },
      certificate: '/pebble/certs/localhost/cert.pem',
      ...{ privateKey: '/pebble/certs/localhost/key.pem', httpPort: 80, tlsPort: 443 },
      ...{ retryAfter: { authz: 1, order: 1 } },
      profiles: { default: { description: 'as usual', validityPeriod: 7_776_000 } },
    },
  })
  const programs = `echo '${settings}' >/tmp/pebble.json
pebble-names -defaultIPv4 ${address} -defaultIPv6 '' -dnsserver :8053 -management :8055 -http01 '' -https01 '' -tlsalpn01 '' -doh '' &
PEBBLE_VA_NOSLEEP=1 exec pebble -config /tmp/pebble.json -dnsserver 127.0.0.1:8053`
  const { stdout } = spawnSync('docker', ['ps', '-aq', '--filter', `name=^${name}$`])
  if (stdout.toString().trim()) docker('rm', '-f', name)
  docker(
    ...['run', '-d', '--rm', '--name', name, '--network', 'let-there-be-testlab', '--ip', place],
    ...['let-there-be-agent-test', 'sh', '-c', programs],
  )
  const names = createServer((request, answer) => {
    let text = ''
    request.on('data', (part: Buffer) => (text += part.toString()))
    request.on('end', () => {
      const right = `Basic ${Buffer.from('me:opens-the-dns').toString('base64')}`
      if (request.headers.authorization !== right) return answer.writeHead(401).end()
      const { fqdn: host, value } = JSON.parse(text) as Record<string, string>
      const call = request.url === '/present' ? 'set-txt' : 'clear-txt'
      const body = JSON.stringify({ host, value })
      return void fetch(`http://${place}:8055/${call}`, { method: 'POST', body }).then(() =>
        answer.end(),
      )
    })
  })
  // The network of the lab begins at this computer.
  await new Promise<void>((resolve) => names.listen(0, '172.30.77.1', resolve))
  const port = String((names.address() as { port: number }).port)
  const root = docker('exec', name, 'cat', '/pebble/certs/pebble.minica.pem')
  return {
    place,
    way: (password: string) => ({
      ...{ authority: 'https://pebble:14000/dir', root, email: '', provider: 'httpreq', wait: 1 },
      resolvers: [`${place}:8053`],
      values: {
        ...{ HTTPREQ_ENDPOINT: `http://172.30.77.1:${port}`, HTTPREQ_USERNAME: 'me' },
        ...{ HTTPREQ_PASSWORD: password, HTTPREQ_POLLING_INTERVAL: '1' },
      },
    }),
    stop: () => {
      names.close()
      docker('rm', '-f', name)
    },
  }
}

/** What somebody says who speaks first. Nothing: nobody is there, or we are not welcome. */
const greeting = (host: string, port: number) =>
  new Promise<string>((resolve) => {
    const link = plainly({ host, port, timeout: 5000 })
    const end = (said: string) => {
      link.destroy()
      resolve(said)
    }
    link.once('data', (said: Buffer) => {
      end(said.toString())
    })
    for (const over of ['error', 'timeout', 'close']) {
      link.once(over, () => {
        end('')
      })
    }
  })

it('makes a machine with NGINX, and an app gets a name', { timeout: 900_000 }, async () => {
  expect(await machine('gateway')).toBeUndefined()
  const now = async () => (await read('nginx', 'server')) as WebServer
  const change = async (wish: object) => {
    const seen = await owner.post('/api/apps/nginx/reads/preview', wish)
    expect(seen).toMatchObject({ status: 200, body: { works: true } })
    const files = (seen.body as WebPreview).files.map(({ path, digest, text, link }) => ({
      ...{ path, digest, text, link },
    }))
    const deed = { action: 'nginx.config.change', object: `nginx/${files.at(-1)?.path ?? ''}` }
    const url = '/api/apps/nginx/actions/config'
    expect(await owner.confirmed(deed, 'POST', `${url}.change`, { files })).toMatchObject({
      status: 200,
    })
    const { waiting } = await now()
    expect(await owner.post(`${url}.keep`, { id: waiting?.id })).toMatchObject({ status: 200 })
  }
  const certify = async (action: string, input: object) => {
    const answer = await owner.post(`/api/apps/nginx/actions/certificate.${action}`, input)
    expect(answer).toMatchObject({ status: 200 })
    const { task } = answer.body as { task?: string }
    return task ? over(task) : undefined
  }
  const certificates = async () =>
    ((await read('nginx', 'certificates')) as WebCertificates).certificates
  let authority: Awaited<ReturnType<typeof startAuthority>> | undefined
  try {
    const address = await place('gateway', { module: 'nginx' })
    expect(await now()).toMatchObject({ isRunning: true, isBroken: false, sites: [] })
    // Whoever comes with a name that nobody knows gets no answer at all.
    expect(await visit(address, 'host.example.com')).toEqual(expect.any(String))

    const form = {
      ...{ names: ['host.example.com'], websocket: true, upload: 100, allowed: [], more: '' },
      ...{ target: { scheme: 'https', host: '172.30.77.10', port: 8006 }, certificate: null },
      forced: true,
    }
    await change({ form, file: null })
    expect(await visit(address, 'host.example.com')).toBe(200)
    expect(await visit(address, 'other.example.com')).toEqual(expect.any(String))
    expect(await read('nginx', 'replies')).toMatchObject({
      targets: [{ target: 'https://172.30.77.10:8006', works: true }],
    })
    // What is no website goes on as it is: the host's own SSH greets first.
    const port = {
      ...{ name: 'SSH of the host', protocol: 'tcp', port: 2222, allowed: [], isOn: true },
      target: { host: '172.30.77.10', port: 22 },
    }
    await change({ ports: [port] })
    expect(await greeting(address, 2222)).toMatch(/^SSH-2\.0-/)
    expect((await now()).ports).toMatchObject({ missing: null, ours: [port], others: [] })
    expect(await read('nginx', 'replies')).toMatchObject({
      targets: [
        ...[{ target: 'https://172.30.77.10:8006' }],
        ...[{ target: 'tcp://172.30.77.10:22', works: true }],
      ],
    })
    await change({ ports: [{ ...port, allowed: ['10.9.9.9'] }] })
    expect(await greeting(address, 2222)).toBe('')
    await change({ ports: [] })
    expect(await greeting(address, 2222)).toBe('')
    expect(await visit(address, 'host.example.com')).toBe(200)
    // It is the maker's own, and nobody else gets in the way we came.
    const id = (await machine('gateway'))?.id ?? ''
    expect(shell(`qm guest exec ${id} -- apt-cache policy nginx`)).toContain('nginx.org')
    expect(shell(`qm guest exec ${id} -- ls -A /home/debian/.ssh`)).not.toContain('authorized_keys')

    authority = await startAuthority(address)
    shell(`qm guest exec ${id} -- sh -c 'echo ${authority.place} pebble >>/etc/hosts'`)
    await certify('way', authority.way('wrong'))
    const star = { name: 'example.com', names: ['example.com', '*.example.com'], how: 'dns' }
    const refused = await certify('get', star)
    expect(refused).toMatchObject({ problem: { code: 'refused', detail: 'certificate_failed' } })
    expect(JSON.stringify(refused?.log)).toContain('401')
    await certify('way', authority.way('opens-the-dns'))
    const got = await certify('get', star)
    expect(got, JSON.stringify(got?.log)).toMatchObject({ state: 'done' })
    const named = { name: 'host.example.com', names: ['host.example.com'], how: 'http' }
    const second = await certify('get', named)
    expect(second, JSON.stringify(second?.log)).toMatchObject({ state: 'done' })

    const file = (await now()).sites[0]?.file ?? null
    const use = async (name: string) => {
      const one = (await certificates()).find((other) => other.name === name)
      const certificate = { chain: one?.chain, key: one?.key }
      await change({ form: { ...form, certificate }, file })
    }
    await use('host.example.com')
    expect(await visit(address, 'host.example.com')).toBe(301)
    expect(await shown(address, 'host.example.com')).toMatch(/^DNS:host.example.com from Pebble/)
    // Everybody is sent on now, except for the authority that looks for its answer.
    const before = (await certificates()).find(({ name }) => name === 'host.example.com')
    const renewed = await certify('renew', { name: 'host.example.com' })
    expect(renewed, JSON.stringify(renewed?.log)).toMatchObject({ state: 'done' })
    const after = (await certificates()).find(({ name }) => name === 'host.example.com')
    expect(after?.from).not.toBe(before?.from)
    await use('example.com')
    expect(await shown(address, 'host.example.com')).toContain('DNS:*.example.com')
    expect(await certificates()).toMatchObject([
      { name: 'example.com', sites: ['host.example.com'], problem: '' },
      { name: 'host.example.com', sites: [], problem: '' },
    ])
  } finally {
    authority?.stop()
    await remove('gateway')
  }
})

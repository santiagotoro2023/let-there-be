import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import about from '../../package.json' with { type: 'json' }

/**
 * Our agent on a machine with WireGuard, without a network (docs/AGENT.md). It answers as
 * agent/wireguard.go does. The same tests run against it and against the real one.
 */

interface Wish {
  name: string
  person: string
  on: boolean
  reach: { kind: string; places: string[] }
  networks: string[]
  keepalive: number
  addresses: string[]
}
interface Device extends Wish {
  id: string
  publicKey: string
  endpoint: string
  seen: number
  received: number
  sent: number
  foreign: boolean
}
interface Settings {
  addresses: string[]
  port: number
  mtu: number
  advice: { endpoint: string; dns: string[]; routes: string[] }
}

export interface FakeWireguard {
  address: URL
  /** Of the agent. */
  version: string
  secret: string
  devices: Device[]
  settings: Settings
  /** How long a change waits for an answer. */
  countdownMs: number
  /** What an outside server sees. */
  outside: { address: string; shared: boolean }
  /** A phone uses the file it was given. */
  connect: (name: string) => void
  close: () => Promise<void>
}

class Refusal extends Error {
  readonly status: number
  readonly body: { code: string; detail?: string }
  constructor(status: number, code: string, detail?: string) {
    super(code)
    this.status = status
    this.body = { code, ...(detail && { detail }) }
  }
}
const key = () => randomBytes(32).toString('base64')

export async function startWireguard({ port = 0, at = '127.0.0.1' } = {}): Promise<FakeWireguard> {
  const secret = 'the-secret-of-the-agent'
  let publicKey = key()
  let waiting: { id: string; until: Date; back: () => void; timer: NodeJS.Timeout } | undefined
  const digest = () =>
    createHash('sha256')
      .update(JSON.stringify([fake.settings, publicKey, fake.devices]))
      .digest('hex')

  const free = () => {
    const base = (fake.settings.addresses[0] ?? '').replace(/\.\d+\/\d+$/, '')
    for (let last = 2; last < 255; last++) {
      const one = `${base}.${String(last)}/32`
      if (!fake.devices.some(({ addresses }) => addresses.includes(one))) return [one]
    }
    throw new Refusal(409, 'conflict', 'vpn_full')
  }
  const introduce = (device: Device) => {
    const { advice, port: at } = fake.settings
    if (!advice.endpoint) throw new Refusal(409, 'conflict', 'no_endpoint')
    device.publicKey = key()
    const routes =
      advice.routes.length === 0 || device.reach.kind === 'internet'
        ? ['0.0.0.0/0', '::/0']
        : advice.routes
    return [
      '[Interface]',
      `PrivateKey = ${key()}`,
      `Address = ${device.addresses.join(', ')}`,
      ...(advice.dns.length > 0 ? [`DNS = ${advice.dns.join(', ')}`] : []),
      '',
      '[Peer]',
      `PublicKey = ${publicKey}`,
      `PresharedKey = ${key()}`,
      `Endpoint = ${advice.endpoint}:${String(at)}`,
      `AllowedIPs = ${routes.join(', ')}`,
      `PersistentKeepalive = ${String(device.keepalive || 25)}`,
      '',
    ].join('\n')
  }
  const find = (id: string) => {
    const found = fake.devices.find((one) => one.id === id && !one.foreign)
    if (!found) throw new Refusal(404, 'not_found')
    return found
  }
  const take = (device: Device, { addresses, ...wish }: Wish) => {
    const whole = (all: string[]) => all.map((one) => (one.includes('/') ? one : `${one}/32`))
    const wanted = addresses.length > 0 ? whole(addresses) : device.addresses
    const taken = fake.devices.filter((one) => one !== device).flatMap((one) => one.addresses)
    if (wanted.some((one) => taken.includes(one)))
      throw new Refusal(409, 'conflict', 'address_clash')
    const reach = { ...wish.reach, places: whole(wish.reach.places) }
    Object.assign(device, wish, { reach, addresses: wanted.length > 0 ? wanted : free() })
  }
  const nothingWaits = () => {
    if (waiting) throw new Refusal(409, 'conflict', 'change_waiting')
  }

  const answer = (method: string, path: string, body: unknown): unknown => {
    const [, place = '', id = '', deed = ''] =
      /^\/v1\/(wireguard\/devices|wireguard\/history|changes)\/([^/]+)(?:\/(\w+))?$/.exec(path) ??
      []
    const own = decodeURIComponent(id)
    switch (`${method} ${place || path.replace('/v1/', '')}${deed && '/'}${deed}`) {
      case 'GET status':
        return { version: fake.version, modules: ['wireguard'], machine: 'vpn' }
      case 'GET wireguard':
        return {
          ...{ running: true, forwarding: true, digest: digest(), publicKey, ...fake.settings },
          ...{ commands: [], devices: fake.devices },
          ...{ networks: ['192.168.1.0/24'], resolvers: ['192.168.1.1'] },
          waiting: waiting ? { id: waiting.id, until: waiting.until.toISOString() } : null,
        }
      case 'PUT wireguard': {
        const {
          digest: base,
          newKey,
          ...wanted
        } = body as Settings & {
          digest: string
          newKey: boolean
        }
        if (base !== digest()) throw new Refusal(409, 'conflict', 'file_changed')
        nothingWaits()
        const { addresses, port, mtu } = fake.settings
        const now = [wanted.addresses, wanted.port, wanted.mtu]
        if (!newKey && JSON.stringify([addresses, port, mtu]) === JSON.stringify(now)) {
          fake.settings = wanted
          return { waiting: null }
        }
        const before = [fake.settings, publicKey] as const
        fake.settings = wanted
        if (newKey) publicKey = key()
        const back = () => {
          ;[fake.settings, publicKey] = before
          waiting = undefined
        }
        waiting = {
          ...{
            id: randomUUID().replaceAll('-', ''),
            until: new Date(Date.now() + fake.countdownMs),
          },
          ...{ back, timer: setTimeout(back, fake.countdownMs) },
        }
        return { waiting: { id: waiting.id, until: waiting.until.toISOString() } }
      }
      case 'POST changes/keep':
      case 'POST changes/rollback':
        if (waiting?.id !== own) throw new Refusal(404, 'not_found')
        clearTimeout(waiting.timer)
        if (deed === 'rollback') waiting.back()
        waiting = undefined
        return {}
      case 'POST wireguard/devices': {
        nothingWaits()
        const device = {
          ...{ id: randomUUID(), publicKey: '', endpoint: '', seen: 0, received: 0, sent: 0 },
          ...{ foreign: false, addresses: [] as string[] },
        } as unknown as Device
        take(device, body as Wish)
        const config = introduce(device)
        fake.devices.push(device)
        return { id: device.id, config }
      }
      case 'PUT wireguard/devices':
        nothingWaits()
        take(find(own), body as Wish)
        return {}
      case 'POST wireguard/devices/key': {
        nothingWaits()
        const config = introduce(find(own))
        Object.assign(find(own), { endpoint: '', seen: 0, received: 0, sent: 0 })
        return { id: own, config }
      }
      case 'DELETE wireguard/devices':
        nothingWaits()
        fake.devices.splice(fake.devices.indexOf(find(own)), 1)
        return {}
      case 'GET wireguard/history': {
        const found = fake.devices.find((one) => one.id === own)
        const now = Math.floor(Date.now() / 60_000) * 60
        const minutes = Array.from({ length: found?.seen ? 180 : 0 }, (_, at) => ({
          at: now - (180 - at) * 60,
          received: Math.round(400_000 * (1 + Math.sin(at / 9)) ** 2),
          sent: Math.round(2_500_000 * (1 + Math.sin(at / 14)) ** 2),
        }))
        return { minutes }
      }
      case 'POST wireguard/outside':
        return fake.outside
      default:
        throw new Refusal(404, 'not_found')
    }
  }

  const server = createServer((request, reply) => {
    let text = ''
    request.on('data', (part: Buffer) => (text += part.toString()))
    request.on('end', () => {
      reply.setHeader('content-type', 'application/json')
      try {
        if (request.headers.authorization !== `Bearer ${secret}`) {
          throw new Refusal(401, 'credential_rejected')
        }
        const body: unknown = text ? JSON.parse(text) : undefined
        reply.end(JSON.stringify(answer(request.method ?? '', request.url ?? '', body)))
      } catch (error) {
        const known = error instanceof Refusal ? error : new Refusal(500, 'internal')
        reply.statusCode = known.status
        reply.end(JSON.stringify(known.body))
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(port, at, resolve))
  const fake: FakeWireguard = {
    address: new URL(`http://${at}:${String((server.address() as AddressInfo).port)}/`),
    ...{ version: about.version, secret, devices: [], countdownMs: 60_000 },
    settings: {
      ...{ addresses: ['10.94.17.1/24'], port: 51820, mtu: 0 },
      advice: { endpoint: '', dns: [], routes: [] },
    },
    outside: { address: '203.0.113.20', shared: false },
    connect: (name) => {
      const found = fake.devices.find((one) => one.name === name)
      if (!found) throw new Error(`no device ${name}`)
      Object.assign(found, {
        ...{ endpoint: '198.51.100.7:40112', seen: Math.floor(Date.now() / 1000) - 20 },
        ...{ received: 48_300_000, sent: 912_000_000 },
      })
    },
    close: () =>
      new Promise((resolve) => {
        if (waiting) clearTimeout(waiting.timer)
        server.close(() => {
          resolve()
        })
        server.closeAllConnections()
      }),
  }
  return fake
}

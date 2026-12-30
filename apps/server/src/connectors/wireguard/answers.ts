import { vpnReaches, type VpnDevice, type VpnHistory, type VpnServer } from '@let-there-be/shared'
import { z } from 'zod'

/** As the agent answers (agent/wireguard.go). What is empty over there may be missing. */
const list = z
  .array(z.string())
  .nullish()
  .transform((all) => all ?? [])

export const overview = z.object({
  running: z.boolean(),
  forwarding: z.boolean(),
  digest: z.string(),
  publicKey: z.string(),
  addresses: list,
  port: z.number(),
  mtu: z.number(),
  advice: z.object({ endpoint: z.string(), dns: list, routes: list }),
  commands: list,
  networks: list,
  resolvers: z.array(z.string()),
  waiting: z.object({ id: z.string(), until: z.string() }).nullable(),
  devices: z.array(
    z.object({
      ...{ id: z.string(), name: z.string(), person: z.string().default(''), on: z.boolean() },
      reach: z.object({ kind: z.enum(vpnReaches), places: list }),
      ...{ networks: list, addresses: list, keepalive: z.number().default(0) },
      ...{ publicKey: z.string(), endpoint: z.string(), foreign: z.boolean() },
      ...{ seen: z.number(), received: z.number(), sent: z.number() },
    }),
  ),
})
export type Overview = z.infer<typeof overview>

/** Whoever is there says so every two minutes. Then a minute for what gets lost on the way. */
const quietSeconds = 180

const deviceOf = (now: number, one: Overview['devices'][number]): VpnDevice => {
  const { foreign, seen, on, ...rest } = one
  return {
    ...{ ...rest, on, isForeign: foreign },
    lastSeen: seen === 0 ? null : new Date(seen * 1000).toISOString(),
    isConnected: on && seen > 0 && now / 1000 - seen < quietSeconds,
  }
}

export const serverOf = (
  { running, forwarding, advice, waiting, devices, ...rest }: Overview,
  machine: string,
  now = Date.now(),
): VpnServer => ({
  ...{ ...rest, machine, ...advice, isRunning: running, isForwarding: forwarding },
  waiting: waiting && {
    id: waiting.id,
    secondsLeft: Math.max(0, Math.round((Date.parse(waiting.until) - now) / 1000)),
  },
  devices: devices.map((one) => deviceOf(now, one)),
})

export const history = z.object({
  minutes: z.array(z.object({ at: z.number(), received: z.number(), sent: z.number() })),
})

export const historyOf = ({ minutes }: z.infer<typeof history>): VpnHistory => ({
  times: minutes.map(({ at }) => at),
  received: minutes.map(({ received }) => received / 60),
  sent: minutes.map(({ sent }) => sent / 60),
})

export const made = z.object({ config: z.string() })
export const nothing = z.object({})
export const outside = z.object({ address: z.string(), shared: z.boolean() })

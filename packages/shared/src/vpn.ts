import { z } from 'zod'

/** What a device may reach through the VPN. */
export const vpnReaches = ['everything', 'internet', 'chosen'] as const
export type VpnReach = (typeof vpnReaches)[number]

const network = z.union([z.cidrv4(), z.cidrv6()])
const address = z.union([z.ipv4(), z.ipv6()])
/** One machine or a whole network. */
export const vpnPlace = z.union([address, network])
const deviceId = z.string().regex(/^[\w+/=-]{1,64}$/)

/** What somebody decides about a device. The keys are made by the server. */
export const vpnDeviceWish = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    // Its bytes count over there, and it stands in one line of a file.
    .regex(/^\P{Cc}+$/u),
  /** Whose it is. */
  person: z
    .string()
    .trim()
    .max(60)
    .regex(/^\P{Cc}*$/u),
  on: z.boolean(),
  reach: z.strictObject({ kind: z.enum(vpnReaches), places: z.array(vpnPlace).max(50) }),
  /** Networks behind it, for a router that connects another house. */
  networks: z.array(network).max(20),
  /** In seconds. 0: as we propose it. */
  keepalive: z.int().min(0).max(65_535),
  /** Empty: the next free ones. */
  addresses: z.array(vpnPlace).max(4),
})
export type VpnDeviceWish = z.infer<typeof vpnDeviceWish>
/** Whether it may connect is changed on its own, because that is a bigger step. */
export const vpnDeviceChange = vpnDeviceWish.omit({ on: true }).extend({ id: deviceId })
export const vpnDeviceOnly = z.strictObject({ id: deviceId })

export const vpnDevice = vpnDeviceWish.extend({
  // Other people's words are shown as they are.
  ...{ id: z.string(), name: z.string(), person: z.string() },
  reach: z.strictObject({ kind: z.enum(vpnReaches), places: z.array(z.string()) }),
  networks: z.array(z.string()),
  addresses: z.array(z.string()),
  publicKey: z.string(),
  /** Where it calls from. Empty: it has not called yet. */
  endpoint: z.string(),
  lastSeen: z.string().nullable(),
  isConnected: z.boolean(),
  /** In bytes, since the server was started. */
  received: z.number(),
  sent: z.number(),
  /** It stood in the file before us, and stays as it is. */
  isForeign: z.boolean(),
})
export type VpnDevice = z.infer<typeof vpnDevice>

export const vpnServerWish = z.strictObject({
  /** Of the file it is based on. */
  digest: z.string().max(100),
  /** Its own address in the network of the VPN, with its length. */
  addresses: z.array(network).min(1).max(4),
  port: z.int().min(1).max(65_535),
  /** 0: WireGuard decides. */
  mtu: z.union([z.literal(0), z.int().min(1280).max(9000)]),
})
export type VpnServerWish = z.infer<typeof vpnServerWish>

/** What devices are told. Those that have their file already do not hear of it. */
export const vpnAdvice = vpnServerWish.pick({ digest: true }).extend({
  /** Under which name or address devices find it from outside. */
  endpoint: z.union([
    z.literal(''),
    address,
    z
      .string()
      .regex(/^(?=.{1,253}$)[a-zA-Z\d]([a-zA-Z\d.-]*[a-zA-Z\d])?$/)
      // Otherwise a mistyped address would count as a name.
      .regex(/[a-zA-Z]/),
  ]),
  dns: z.array(address).max(4),
  /** What devices send through the VPN. Empty: everything. */
  routes: z.array(network).max(50),
})
export type VpnAdvice = z.infer<typeof vpnAdvice>

export const vpnServer = z.strictObject({
  machine: z.string(),
  isRunning: z.boolean(),
  /** Whether the machine passes on what is not for itself. */
  isForwarding: z.boolean(),
  publicKey: z.string(),
  digest: z.string(),
  addresses: z.array(z.string()),
  port: z.number(),
  mtu: z.number(),
  endpoint: z.string(),
  dns: z.array(z.string()),
  routes: z.array(z.string()),
  /** Commands that somebody has written into the file. */
  commands: z.array(z.string()),
  /** Where the machine stands, to propose something. */
  networks: z.array(z.string()),
  /** Who turns names into addresses for it. */
  resolvers: z.array(z.string()),
  /** A change that goes back by itself if nobody says that they are still there. */
  waiting: z.strictObject({ id: z.string(), secondsLeft: z.number() }).nullable(),
  devices: z.array(vpnDevice),
})
export type VpnServer = z.infer<typeof vpnServer>

export const vpnHistory = z.strictObject({
  /** In seconds since 1970. */
  times: z.array(z.number()),
  /** Bytes per second. */
  received: z.array(z.number()),
  sent: z.array(z.number()),
})
export type VpnHistory = z.infer<typeof vpnHistory>

/** What an outside server sees of it. */
export const vpnOutside = z.strictObject({
  address: z.string(),
  /** The provider shares this address among several homes. */
  isShared: z.boolean(),
  /** Where the name leads to that devices use. `null`: none is set, or it leads nowhere. */
  leadsTo: z.array(z.string()).nullable(),
})
export type VpnOutside = z.infer<typeof vpnOutside>

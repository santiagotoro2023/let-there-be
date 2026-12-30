import { z } from 'zod'

/** `own`: changes only what Let There Be has made there. `whole`: everything on that host. */
export const hostScopes = ['own', 'whole'] as const
export type HostScope = (typeof hostScopes)[number]

/** What our own program looks after on a machine (docs/AGENT.md). */
export const agentModules = ['wireguard', 'nginx', 'ollama'] as const
export type AgentModule = (typeof agentModules)[number]

export const newPairing = z.union([
  z.strictObject({ scope: z.enum(hostScopes) }),
  z.strictObject({ module: z.enum(agentModules) }),
])
export type NewPairing = z.infer<typeof newPairing>

/** A line for the shell of a machine, which connects it. Works once, and not for long. */
export const pairing = z.strictObject({
  id: z.string(),
  line: z.string(),
  until: z.string(),
  /** The app that the host has become here, once it has answered. */
  app: z.string().nullable(),
})
export type Pairing = z.infer<typeof pairing>

/** What `deploy/add-proxmox-host.sh` hands over. */
export const hostReport = z.strictObject({
  token: z
    .string()
    .regex(/^[\w.-]+@[\w.-]+![\w.-]+$/)
    .max(200),
  secret: z.string().min(1).max(200),
  /** Of the certificate it shows on port 8006. */
  fingerprint: z.string().regex(/^([\dA-F]{2}:){31}[\dA-F]{2}$/),
  version: z.string().max(40),
  node: z.string().max(100),
  scope: z.enum(hostScopes),
  addresses: z.array(z.union([z.ipv4(), z.ipv6()])).max(50),
})
export type HostReport = z.infer<typeof hostReport>

/** What `deploy/add-agent.sh` hands over. */
export const agentReport = hostReport
  .pick({ secret: true, fingerprint: true, version: true, addresses: true })
  .extend({ module: z.enum(agentModules), machine: z.string().max(100) })
export type AgentReport = z.infer<typeof agentReport>

/** A small machine of its own for something our agent looks after, made on a connected host. */
export const newPlace = z.strictObject({
  /** The app that the host is here. */
  host: z.string().max(64),
  module: z.enum(agentModules),
  name: z
    .string()
    .regex(/^[a-z\d]([a-z\d-]{0,61}[a-z\d])?$/i)
    .max(63),
  node: z.string().min(1).max(100),
  storage: z.string().min(1).max(100),
  bridge: z.string().min(1).max(40),
  /** With its length. It has to stay the same, because the router leads there. */
  address: z.cidrv4(),
  gateway: z.ipv4(),
  /** Without it: as large as this thing needs to be. Memory in MiB, disk in GiB. */
  size: z
    .strictObject({
      cores: z.int().min(1).max(512),
      memory: z.int().min(512).max(8_388_608),
      disk: z.int().min(4).max(131_072),
    })
    .optional(),
  /** The graphics card that it gets, by the name the host has for it. */
  card: z.string().min(1).max(200).nullable().optional(),
})
export type NewPlace = z.infer<typeof newPlace>

export const addressWish = z.strictObject({ network: z.cidrv4(), gateway: z.ipv4() })
export const freeAddress = z.strictObject({ address: z.string().nullable() })

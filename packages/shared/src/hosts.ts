import { z } from 'zod'

/** `own`: changes only what Let There Be has made there. `whole`: everything on that host. */
export const hostScopes = ['own', 'whole'] as const
export type HostScope = (typeof hostScopes)[number]

/** What our own program looks after on a machine (docs/AGENT.md). */
export const agentModules = ['wireguard'] as const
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

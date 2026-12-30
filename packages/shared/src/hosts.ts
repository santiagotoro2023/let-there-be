import { z } from 'zod'

/** `own`: changes only what Let There Be has made there. `whole`: everything on that host. */
export const hostScopes = ['own', 'whole'] as const
export type HostScope = (typeof hostScopes)[number]

export const newPairing = z.strictObject({ scope: z.enum(hostScopes) })

/** A line for the shell of a Proxmox host, which connects it. Works once, and not for long. */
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

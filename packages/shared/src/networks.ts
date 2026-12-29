import { z } from 'zod'

export const zones = ['home', 'vpn', 'internet'] as const
export type Zone = (typeof zones)[number]

const rules = {
  /** Whether anybody gets an answer from there at all. */
  open: z.boolean(),
  /** Signing in again after this many hours without use. */
  idleHours: z.number().int().min(1).max(720),
  /** Level 3 and changes to NGINX. */
  dangerous: z.boolean(),
  administration: z.boolean(),
  consoles: z.boolean(),
  ownerSignIn: z.enum(['any', 'passkey', 'never']),
}
const zone = z.strictObject({ ...rules, secondFactor: z.enum(['role', 'always']) })

/** The table in docs/SECURITY.md section 2. */
export const networks = z.strictObject({
  /** Address ranges like 10.0.0.0/24. Everything else is the internet. */
  ranges: z.strictObject({
    home: z.array(z.union([z.cidrv4(), z.cidrv6()])),
    vpn: z.array(z.union([z.cidrv4(), z.cidrv6()])),
  }),
  home: zone,
  vpn: zone,
  /** The only cell that nobody can change: from there, always with a second factor. */
  internet: z.strictObject({ ...rules, secondFactor: z.literal('always') }),
})
export type Networks = z.infer<typeof networks>

const near = {
  open: true,
  idleHours: 7 * 24,
  dangerous: true,
  administration: true,
  consoles: true,
  ownerSignIn: 'any',
  secondFactor: 'role',
} as const

export const defaultNetworks: Networks = {
  ranges: {
    // The ranges that are never used on the internet, plus this machine itself.
    home: [
      '10.0.0.0/8',
      '172.16.0.0/12',
      '192.168.0.0/16',
      '127.0.0.0/8',
      'fc00::/7',
      'fe80::/10',
      '::1/128',
    ],
    vpn: [],
  },
  home: near,
  vpn: near,
  internet: {
    open: false,
    idleHours: 12,
    dangerous: false,
    administration: false,
    consoles: false,
    ownerSignIn: 'passkey',
    secondFactor: 'always',
  },
}

/** What an owner can change about one zone. The internet also refuses another `secondFactor`. */
export const zoneChange = zone.partial()
export type ZoneChange = z.infer<typeof zoneChange>

/** What has to be right before anybody gets an answer from the internet. */
export const internetChecks = z.strictObject({
  /** The address of this app shows a certificate that every browser accepts. */
  certificate: z.boolean(),
  /** Who has no second factor. Nobody: good. */
  without: z.array(z.string()),
  /** This very request came through the trusted proxy, and it said for whom. */
  proxy: z.boolean(),
  /** There is a backup younger than 26 hours. */
  backup: z.boolean(),
})
export type InternetChecks = z.infer<typeof internetChecks>

export const networksView = z.strictObject({
  networks,
  /** From where the person who asks is seen to come. */
  /** The name of this app in the network. Typed before it is opened to the internet. */
  name: z.string(),
  here: z.strictObject({ address: z.string(), zone: z.enum(zones) }),
})
export type NetworksView = z.infer<typeof networksView>

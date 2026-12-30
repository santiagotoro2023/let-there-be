import { z } from 'zod'
import { categoryIds } from './catalogue.ts'
import { errorCodes } from './errors.ts'

const id = z.string().min(1).max(64)
const name = z.string().trim().min(1).max(60)

/** `waiting`: not asked yet, right after a start. */
export const appStates = ['waiting', 'online', 'unreachable'] as const

/** A connected app, as everybody sees it who may see it. */
export const app = z.strictObject({
  id,
  name,
  /** Its file in the catalogue, for the logo. Empty for any other web app. */
  entry: id.nullable(),
  category: z.enum(categoryIds),
  /** Where people open it. */
  address: z.string(),
  /** Shown inside this app instead of only linked. */
  embed: z.boolean(),
  /** What speaks with it. Decides which pages it has here: `tile` has none of its own. */
  connector: id,
  /** As it says itself, once it has answered. */
  version: z.string().nullable(),
  /** What this person may do with it, or with something in it, for example `model.delete`. */
  actions: z.array(z.string()),
  state: z.enum(appStates),
  /** Since when it is in that state. */
  since: z.string().nullable(),
  /** Why it is unreachable. */
  problem: z.enum(errorCodes).nullable(),
})
export type App = z.infer<typeof app>

/** With or without a scheme: people copy what they see. */
const fingerprint = z.string().regex(/^([\dA-F]{2}:){31}[\dA-F]{2}$/)

export const checkAddress = z.strictObject({
  address: z.string().trim().min(1).max(500),
  /** Once an admin has confirmed the certificate, to look at the page behind it. */
  fingerprint: fingerprint.optional(),
})

/** What an address says about itself, before it is added. */
export const checkedAddress = z.strictObject({
  /** Complete, as it will be stored. */
  address: z.string(),
  /** Empty without HTTPS. */
  certificate: z
    .strictObject({
      fingerprint: z.string(),
      subject: z.string(),
      validTo: z.string(),
      /** If not, an admin has to compare and confirm it. */
      trusted: z.boolean(),
    })
    .nullable(),
  /** Whether it lets itself be shown inside this app. Unknown until its certificate is confirmed. */
  embeddable: z.boolean().nullable(),
})
export type CheckedAddress = z.infer<typeof checkedAddress>

export const newApp = z.strictObject({
  name,
  entry: id.nullable(),
  category: z.enum(categoryIds),
  address: z.url({ protocol: /^https?$/ }).max(500),
  /** Of the certificate the admin has confirmed, if no known authority vouches for it. */
  fingerprint: fingerprint.nullable(),
  embed: z.boolean(),
  /** What its connector needs to get in. Nobody ever gets to see it again. */
  credentials: z.record(z.string().max(40), z.string().min(1).max(4000)).optional(),
  /** Who may see it besides admins. */
  roleIds: z.array(id).max(100),
  groupIds: z.array(id).max(100),
})
export type NewApp = z.infer<typeof newApp>

export const appChange = z
  .strictObject({
    name,
    category: newApp.shape.category,
    address: newApp.shape.address,
    fingerprint: newApp.shape.fingerprint,
    embed: z.boolean(),
    /** Those that are named. The others stay. */
    credentials: newApp.shape.credentials.unwrap(),
    /** Whatever its connector wants to know. That one checks it. */
    settings: z.record(z.string(), z.unknown()),
  })
  .partial()
export type AppChange = z.infer<typeof appChange>

/** What only admins see, on the page with its settings. */
export const appSettings = z.strictObject({
  connector: id,
  fingerprint: newApp.shape.fingerprint,
  settings: z.record(z.string(), z.unknown()),
  /** What it needs to get in, and since when it has it. Never the value. */
  credentials: z.array(
    z.strictObject({ field: z.string(), secret: z.boolean(), changedAt: z.string().nullable() }),
  ),
  /** Our agent beside it, once it has answered. */
  agent: z
    .strictObject({
      version: z.string(),
      isOld: z.boolean(),
      /** We get into its machine, so nobody has to do anything. */
      byItself: z.boolean(),
    })
    .nullable(),
})
export type AppSettings = z.infer<typeof appSettings>

/** Minutes between two questions to a tile. */
export const tileMinutes = [1, 5, 15, 60] as const
export const tileSettings = z.strictObject({
  /** Which answers mean that it is alive. Without them the usual ones. */
  expected: z.array(z.int().min(100).max(599)).min(1).max(20).optional(),
  minutes: z.literal(tileMinutes).optional(),
})
export type TileSettings = z.infer<typeof tileSettings>

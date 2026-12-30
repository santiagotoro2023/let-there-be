import { z } from 'zod'
import { errorCodes } from './errors.ts'
import { zones } from './networks.ts'

/** What people do to Let There Be itself. Apps bring their own, with the app's ID in `app`. */
export const ownActivities = [
  'account.created',
  'sign_in',
  'sign_out',
  'proof',
  'password.changed',
  'passkey.added',
  'passkey.renamed',
  'passkey.removed',
  'code_app.added',
  'code_app.removed',
  'recovery_codes.made',
  'device.signed_out',
  'devices.signed_out',
  'link.added',
  'link.removed',
  'person.invited',
  'invitation.withdrawn',
  'invitation.accepted',
  'person.changed',
  'person.blocked',
  'person.unblocked',
  'person.removed',
  'person.factors_reset',
  'person.way_back',
  'role.added',
  'role.changed',
  'role.removed',
  'group.added',
  'group.removed',
  'right.added',
  'right.removed',
  'provider.added',
  'provider.changed',
  'provider.removed',
  'networks.ranges',
  'networks.rules',
  'defaults.changed',
  'helper.changed',
  'key.changed',
  'backup.made',
  'backup.restored',
  'backup.removed',
  'update.asked',
  'update.installed',
  'updates.changed',
  'app.added',
  'host.pairing',
  'host.connected',
  'host.placed',
  'host.renewed',
  'app.changed',
  'app.removed',
  'task.repeated',
  'task.undone',
  'alert.muted',
  'alert.unmuted',
] as const
export type OwnActivity = (typeof ownActivities)[number]
/** `ollama.model.delete`: the connector and its action. */
export type AppActivity = `${string}.${string}.${string}`

/** `console`: a command on the server itself. `app`: nobody asked, it happened by plan. */
export const activityPlaces = [...zones, 'console', 'app'] as const
export type ActivityPlace = (typeof activityPlaces)[number]

export const activityEntry = z.strictObject({
  id: z.string(),
  at: z.string(),
  /** Empty if nobody was signed in. The name is from that day: people leave, entries stay. */
  person: z.strictObject({ id: z.string(), name: z.string() }).nullable(),
  /** The model that had the idea. The person has said yes to it. */
  proposedBy: z.string().nullable(),
  /** Empty for Let There Be itself. */
  app: z.string().nullable(),
  kind: z.string(),
  /** The name of what it was done to, or nothing. */
  thing: z.string(),
  /** What it was changed to, as the names and values people know. */
  details: z.record(z.string(), z.union([z.string(), z.boolean(), z.number()])),
  from: z.enum(activityPlaces),
  address: z.string(),
  /** Why it failed. Empty if it worked. */
  problem: z.enum(errorCodes).nullable(),
})
export type ActivityEntry = z.infer<typeof activityEntry>

export const activityPage = z.strictObject({
  entries: z.array(activityEntry),
  /** Give this as `before` to get what comes after. Empty at the end. */
  next: z.string().nullable(),
})
export type ActivityPage = z.infer<typeof activityPage>

/** What there is to choose from in the filters. */
export const activityChoices = z.strictObject({
  people: z.array(z.strictObject({ id: z.string(), name: z.string() })),
  apps: z.array(z.string()),
  kinds: z.array(z.string()),
})
export type ActivityChoices = z.infer<typeof activityChoices>

export const activityFilter = z.strictObject({
  /** One entry, for a link that leads to it. */
  id: z.string().max(64).optional(),
  /** Without the coming and going, except where somebody was turned away. */
  changes: z.literal('true').optional(),
  person: z.string().max(64).optional(),
  app: z.string().max(64).optional(),
  kind: z.string().max(100).optional(),
  from: z.enum(activityPlaces).optional(),
  result: z.enum(['done', 'failed']).optional(),
  /** A part of the name of the thing. */
  thing: z.string().max(200).optional(),
  since: z.iso.datetime().optional(),
  before: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
})
export type ActivityFilter = z.infer<typeof activityFilter>

import { z } from 'zod'

/**
 * What cannot be done with one careless request (docs/SECURITY.md section 7). The page asks, the
 * server gives a token for exactly this, and only with it the action runs.
 */
export const ownConfirmable = [
  'person.remove',
  'person.reset_factors',
  'provider.remove',
  'internet.open',
  'task.undo',
  'app.remove',
  'backup.remove',
  'backup.restore',
  'update.install',
] as const
export type OwnConfirmable = (typeof ownConfirmable)[number]

export const confirmation = z.strictObject({
  action: z.string().min(1).max(100),
  /** The ID of what it is done to. Empty if there is only one. */
  object: z.string().max(300),
  /** Its name, typed by the person. Only for level 3. */
  typed: z.string().max(300).optional(),
})
export type Confirmation = z.infer<typeof confirmation>

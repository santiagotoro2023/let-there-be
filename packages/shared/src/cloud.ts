import { z } from 'zod'

/** The account of a service at its maker, which some of its functions need (docs/services/ollama.md). */
export const cloudAccount = z.strictObject({
  /** Everything that needs the maker's servers is switched off, and where that was done. */
  isOff: z.boolean(),
  offBy: z.enum(['nobody', 'environment', 'file', 'both']),
  account: z.discriminatedUnion('state', [
    z.strictObject({
      state: z.literal('in'),
      name: z.string(),
      email: z.string(),
      plan: z.string(),
    }),
    /** Where somebody signs the service in. Whoever opens it gives it their own account. */
    z.strictObject({ state: z.literal('out'), signIn: z.string().nullable() }),
    /** It does not reach its maker at the moment. */
    z.strictObject({ state: z.literal('unknown') }),
  ]),
})
export type CloudAccount = z.infer<typeof cloudAccount>

export const cloudRange = z.enum(['24h', '7d', '30d'])
export type CloudRange = z.infer<typeof cloudRange>

const used = {
  requests: z.number(),
  /** In US dollars, also what the plan pays for. Null if it was not counted that way. */
  value: z.number().nullable(),
  /** In tokens. */
  read: z.number(),
  written: z.number(),
}
const limit = z.strictObject({
  /** In per cent. */
  left: z.number(),
  resetsAt: z.string(),
})

/** What was used of an account, and what is left in it. Money is in US dollars. */
export const cloudUse = z.strictObject({
  included: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('credits'),
      left: z.number(),
      of: z.number(),
      until: z.string(),
    }),
    z.strictObject({ kind: z.literal('limits'), session: limit, weekly: limit }),
  ]),
  /** What was bought on top. */
  bought: z.number(),
  total: z.strictObject(used),
  /** One after the other, also those in which nothing happened. */
  steps: z.array(z.strictObject({ from: z.string(), ...used })),
  models: z.array(z.strictObject({ name: z.string(), ...used })),
})
export type CloudUse = z.infer<typeof cloudUse>

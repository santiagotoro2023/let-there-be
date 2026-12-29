import { z } from 'zod'
import { zones } from './networks.ts'

export const languages = ['en', 'de'] as const
export type Language = (typeof languages)[number]

export const builtInRoles = ['owner', 'admin', 'member', 'guest'] as const
export type BuiltInRole = (typeof builtInRoles)[number]

const signIn = z.strictObject({
  /** False when opened by address: a passkey belongs to a name with HTTPS. */
  passkeys: z.boolean(),
  zone: z.enum(zones),
})

export const me = z.strictObject({
  id: z.string(),
  name: z.string(),
  displayName: z.string(),
  role: z.strictObject({ id: z.string(), name: z.string().nullable(), base: z.enum(builtInRoles) }),
  language: z.enum(languages),
  factors: z.strictObject({
    passkeys: z.number().int(),
    app: z.boolean(),
    /** How many are left. */
    recoveryCodes: z.number().int(),
  }),
  /** An admin who borrows these eyes. Nothing can be changed meanwhile. */
  viewingAs: z.boolean(),
  /** Whether the role or the network demands a second factor. */
  factorDemanded: z.boolean(),
})
export type Me = z.infer<typeof me>

/** What the browser has to show: the wizard, the sign-in, one of its steps, or the app. */
export const sessionState = z.discriminatedUnion('state', [
  signIn.extend({ state: z.literal('setup') }),
  signIn.extend({ state: z.literal('signed_out') }),
  /** Name and password were right, the code is missing. */
  signIn.extend({ state: z.literal('code') }),
  /** Has to set up a second factor before anything else. */
  signIn.extend({ state: z.literal('factor'), me }),
  signIn.extend({ state: z.literal('signed_in'), me }),
])
export type SessionState = z.infer<typeof sessionState>

/** Without line breaks and signs nobody sees, so that two people never look the same. */
export const personName = z
  .string()
  .transform((name) => name.normalize('NFKC').replaceAll(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(1)
      .max(60)
      .regex(/^[^\p{C}]+$/u),
  )
/** Long enough for any password manager, short enough that hashing it costs nothing extra. */
export const passwordInput = z.string().min(1).max(256)

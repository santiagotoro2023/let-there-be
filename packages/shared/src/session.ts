import { z } from 'zod'
import { helperState } from './helper.ts'
import { zones } from './networks.ts'
import { preferencesChange, preferencesView } from './preferences.ts'

export const languages = ['en', 'de'] as const
export type Language = (typeof languages)[number]

export const builtInRoles = ['owner', 'admin', 'member', 'guest'] as const
export type BuiltInRole = (typeof builtInRoles)[number]

/** The language belongs to the account, not to the look: messages from the server need it too. */
export const ownPreferencesChange = preferencesChange.extend({
  language: z.enum(languages).optional(),
})
export type OwnPreferencesChange = z.infer<typeof ownPreferencesChange>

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
  /** Whether they were shown around already. */
  toured: z.boolean(),
  factors: z.strictObject({
    passkeys: z.number().int(),
    app: z.boolean(),
    /** How many are left. */
    recoveryCodes: z.number().int(),
  }),
  /** False for people who only come through a sign-in provider. */
  hasPassword: z.boolean(),
  /** An admin who borrows these eyes. Nothing can be changed meanwhile. */
  viewingAs: z.boolean(),
  /** Whether the role or the network demands a second factor. */
  factorDemanded: z.boolean(),
  /** With the first answer, so that the first picture already looks right. */
  preferences: preferencesView,
  /** Null: there is none, or not for them. */
  helper: helperState.nullable(),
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

/** My second factors, for the account page. */
export const ownFactors = z.strictObject({
  app: z.boolean(),
  recoveryCodes: z.number(),
  passkeys: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      createdAt: z.string(),
      lastUsedAt: z.string().nullable(),
    }),
  ),
})
export type OwnFactors = z.infer<typeof ownFactors>

/** One device that is signed in as me. */
export const ownSession = z.strictObject({
  id: z.string(),
  device: z.string(),
  address: z.string(),
  zone: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string(),
  current: z.boolean(),
})
export type OwnSession = z.infer<typeof ownSession>

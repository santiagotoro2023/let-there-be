import { z } from 'zod'

const id = z.string().min(1).max(64)

const settings = {
  /** Stands on the button. */
  name: z.string().trim().min(1).max(60),
  fingerprint: z
    .string()
    .regex(/^(?:[\dA-F]{2}:){31}[\dA-F]{2}$/)
    .nullable(),
  secondFactor: z.boolean(),
  groupsClaim: z.string().trim().min(1).max(200).nullable(),
  roleByGroup: z
    .array(z.strictObject({ group: z.string().trim().min(1).max(200), roleId: id }))
    .max(100),
  newPeopleRoleId: id.nullable(),
}
/** Fixed once people are linked to it. */
const fixed = {
  issuer: z.url({ protocol: /^https?$/ }),
  clientId: z.string().trim().min(1).max(300),
}
const secret = { clientSecret: z.string().min(1).max(1000).optional() }

/** A sign-in provider (docs/SECURITY.md section 3). The secret never comes back. */
export const identityProvider = z.strictObject({
  id,
  ...settings,
  ...fixed,
  hasSecret: z.boolean(),
})
export type IdentityProvider = z.infer<typeof identityProvider>
export const newIdentityProvider = z.strictObject({ ...settings, ...fixed, ...secret })
export const identityProviderChange = z.strictObject({ ...settings, ...secret }).partial()

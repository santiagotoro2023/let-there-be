import { z } from 'zod'
import { builtInRoles, personName } from './session.ts'

const id = z.string().min(1).max(64)

export const person = z.strictObject({
  id,
  name: z.string(),
  displayName: z.string(),
  roleId: id,
  groupIds: z.array(id),
  state: z.enum(['active', 'blocked']),
  secondFactor: z.boolean(),
  createdAt: z.string(),
  lastSeenAt: z.string().nullable(),
})
export type Person = z.infer<typeof person>

export const role = z.strictObject({
  id,
  /** Empty for the four built-in ones. */
  name: z.string().nullable(),
  base: z.enum(builtInRoles),
  factorDemanded: z.boolean(),
})
export type Role = z.infer<typeof role>

export const group = z.strictObject({ id, name: z.string() })
export type Group = z.infer<typeof group>

/** A right: who, where, what, and whether it is given or forbidden (docs/SECURITY.md section 4). */
export const newGrant = z
  .strictObject({
    roleId: id.nullable().default(null),
    groupId: id.nullable().default(null),
    userId: id.nullable().default(null),
    app: id,
    area: z.string().max(100).nullable().default(null),
    action: z.string().min(1).max(100),
    object: z.string().max(300).nullable().default(null),
    effect: z.enum(['allow', 'never']),
  })
  .refine(
    ({ roleId, groupId, userId }) =>
      [roleId, groupId, userId].filter((holder) => holder !== null).length === 1,
    { path: ['roleId'] },
  )
export const grant = z.strictObject({ ...newGrant.shape, id })
export type Grant = z.infer<typeof grant>

export const newInvitation = z.strictObject({
  displayName: personName,
  roleId: id,
  groupIds: z.array(id).max(100),
})
export const invitation = z.strictObject({
  ...newInvitation.shape,
  displayName: z.string(),
  id,
  createdAt: z.string(),
  expiresAt: z.string(),
})
export type Invitation = z.infer<typeof invitation>

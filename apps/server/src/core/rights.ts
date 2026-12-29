import type { BuiltInRole } from '@let-there-be/shared'
import { eq, inArray, or } from 'drizzle-orm'
import { grants, groupMembers } from '../db/schema.ts'
import type { Core } from './core.ts'

export type Grant = typeof grants.$inferSelect

/** What an action of a connector costs (docs/SECURITY.md section 7). Reading is `see`. */
export type Need = 'see' | 'use' | 'manage'

/** One question: may they do this, there, with that? */
export interface Demand {
  app: string
  area: string
  need: Need
  /** The action, if it is one. `see` alone has none. */
  action?: string
  /** Everything the thing can be named by: its ID, its tags, its folder. */
  objects?: readonly string[]
}

/** Everything that decides about a person: base role, and the grants of role, groups and self. */
export interface Rights {
  base: BuiltInRole
  grants: readonly Grant[]
}

const order: Record<Need, number> = { see: 0, use: 1, manage: 2 }
const isNeed = (action: string): action is Need => action in order

export function rightsOf(
  { db }: Pick<Core, 'db'>,
  { userId, role }: { userId?: string; role: { id: string; base: BuiltInRole } },
): Rights {
  if (role.base === 'owner') return { base: 'owner', grants: [] }
  const inGroups = db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId ?? ''))
  const found = db
    .select()
    .from(grants)
    .where(
      or(
        eq(grants.roleId, role.id),
        eq(grants.userId, userId ?? ''),
        inArray(grants.groupId, inGroups),
      ),
    )
    .all()
  return { base: role.base, grants: found }
}

/** Whether a grant speaks about the place at all. */
const isAbout = (grant: Grant, { app, area, objects }: Demand): boolean =>
  grant.app === app &&
  (grant.area === null || grant.area === area) &&
  (grant.object === null || (objects?.includes(grant.object) ?? false))

/** Allowed to do much includes little. One single action includes seeing what it is done to. */
const allows = (grant: Grant, { need, action }: Demand): boolean =>
  isNeed(grant.action)
    ? order[grant.action] >= order[need]
    : need === 'see' || grant.action === action

/** The other way round: never seeing something includes never doing anything with it. */
const forbids = (grant: Grant, { need, action }: Demand): boolean =>
  isNeed(grant.action) ? order[grant.action] <= order[need] : grant.action === action

/** The one check. Lists, search, counts, events, alerts and actions all ask it. */
export function may({ base, grants: all }: Rights, demand: Demand): boolean {
  if (base === 'owner') return true
  const about = all.filter((grant) => isAbout(grant, demand))
  if (about.some((grant) => grant.effect === 'never' && forbids(grant, demand))) return false
  return (
    base === 'admin' || about.some((grant) => grant.effect === 'allow' && allows(grant, demand))
  )
}

/** Whether the app exists for them. Also true if they may see only one thing in it. */
export function seesApp(rights: Rights, app: string): boolean {
  if (rights.base === 'owner') return true
  const own = rights.grants.filter((grant) => grant.app === app)
  const never = own.some(
    ({ effect, action, area, object }) =>
      effect === 'never' && action === 'see' && area === null && object === null,
  )
  if (never) return false
  return (
    rights.base === 'admin' ||
    own.some(
      (grant) =>
        grant.effect === 'allow' &&
        may(rights, {
          app,
          area: grant.area ?? '',
          need: 'see',
          ...(grant.object !== null && { objects: [grant.object] }),
        }),
    )
  )
}

/** Whether there is anything at all in that area with which they may do this. */
export function mayWithSome(rights: Rights, demand: Omit<Demand, 'objects'>): boolean {
  return (
    may(rights, demand) ||
    rights.grants.some(
      ({ app, area, object, effect }) =>
        effect === 'allow' &&
        app === demand.app &&
        (area === null || area === demand.area) &&
        object !== null &&
        may(rights, { ...demand, objects: [object] }),
    )
  )
}

type Given = Pick<Grant, 'app' | 'area' | 'action' | 'object' | 'effect'>

/** Nobody gives a right they do not have, nor takes away what was forbidden to themselves. */
export function mayGive(rights: Rights, given: Given): boolean {
  if (rights.base === 'owner') return true
  if (given.effect === 'never') return true
  // With something forbidden inside, they do not have the whole and cannot give it.
  return !rights.grants.some(
    (own) =>
      own.effect === 'never' &&
      own.app === given.app &&
      (own.area === null || given.area === null || own.area === given.area) &&
      (own.object === null || given.object === null || own.object === given.object) &&
      (isNeed(own.action) && isNeed(given.action)
        ? order[own.action] <= order[given.action]
        : own.action === given.action || isNeed(own.action) || given.action !== 'see'),
  )
}

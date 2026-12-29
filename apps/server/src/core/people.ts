import { randomBytes, randomUUIDv7 } from 'node:crypto'
import type { BuiltInRole, Language } from '@let-there-be/shared'
import { and, eq, gt, inArray, isNull, ne, or } from 'drizzle-orm'
import {
  grants,
  groupMembers,
  groups,
  identities,
  identityProviders,
  invitations,
  passkeys,
  recoveryCodes,
  roles,
  sessions,
  totpSecrets,
  users,
} from '../db/schema.ts'
import { Problem } from '../problem.ts'
import { signInName, type Visitor } from './accounts.ts'
import type { Core } from './core.ts'
import { hasFactor } from './factors.ts'
import { hashPassword, isGoodEnough } from './passwords.ts'
import { mayGive, rightsOf, type Grant } from './rights.ts'
import {
  createSession,
  endSession,
  endSessionsOf,
  hashOf,
  listSessions,
  type Role,
  type Viewer,
} from './sessions.ts'
import { getSetting, networkSettings } from './settings.ts'

const invitationHours = 72

export const roleOf = ({ db }: Core, id: string): Role => {
  const role = db.select().from(roles).where(eq(roles.id, id)).get()
  if (!role) throw new Problem('invalid', { detail: 'role' })
  return role
}

function personOf({ db }: Core, id: string) {
  const found = db
    .select({ user: users, role: roles })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, id))
    .get()
  if (!found) throw new Problem('not_found')
  return found
}

const groupsOf = ({ db }: Core, userId: string) =>
  db
    .select()
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId))
    .all()
    .map(({ groupId }) => groupId)

const checkGroups = ({ db }: Core, ids: readonly string[]) => {
  const known = db
    .select()
    .from(groups)
    .where(inArray(groups.id, [...ids]))
    .all()
  if (known.length !== new Set(ids).size) throw new Problem('invalid', { detail: 'groups' })
}

/** Only an owner appoints owners or touches one. */
function mayManage(viewer: Viewer, ...bases: BuiltInRole[]): void {
  if (viewer.role.base !== 'owner' && bases.includes('owner')) throw new Problem('forbidden')
}

/**
 * A role or a group is a bundle of rights, so the same rule holds as for a single one: nobody gives
 * what they do not have. An admin who may not do everything cannot make one who may.
 */
export function mayHandOut(
  core: Core,
  viewer: Viewer,
  role: Role,
  groupIds: readonly string[],
): void {
  mayManage(viewer, role.base)
  const { rights } = viewer
  if (role.base === 'admin' && rights.grants.some(({ effect }) => effect === 'never')) {
    throw new Problem('forbidden')
  }
  const inside = core.db
    .select()
    .from(grants)
    .where(or(eq(grants.roleId, role.id), inArray(grants.groupId, [...groupIds])))
    .all()
  if (inside.some((grant) => grant.effect === 'allow' && !mayGive(rights, grant))) {
    throw new Problem('forbidden')
  }
}

/** Somebody has to be able to open the last door. */
function keepsAnOwner({ db }: Core, without: string): void {
  const other = db
    .select({ id: users.id })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(and(eq(roles.base, 'owner'), eq(users.state, 'active'), ne(users.id, without)))
    .get()
  if (!other) throw new Problem('conflict', { detail: 'last_owner' })
}

export function listPeople(core: Core) {
  const { db } = core
  const members = db.select().from(groupMembers).all()
  const seen = db.select({ userId: sessions.userId, at: sessions.lastUsedAt }).from(sessions).all()
  return db
    .select()
    .from(users)
    .all()
    .map(({ id, name, displayName, roleId, state, createdAt, lastSeenAt }) => ({
      ...{ id, name, displayName, roleId, state, createdAt },
      groupIds: members.filter(({ userId }) => userId === id).map(({ groupId }) => groupId),
      secondFactor: hasFactor(core, id),
      lastSeenAt:
        [lastSeenAt, ...seen.filter(({ userId }) => userId === id).map(({ at }) => at)]
          .filter((at) => at !== null)
          .sort()
          .at(-1) ?? null,
    }))
}

export interface PersonChange {
  roleId?: string | undefined
  state?: 'active' | 'blocked' | undefined
  groupIds?: string[] | undefined
}

export function changePerson(core: Core, viewer: Viewer, id: string, change: PersonChange): void {
  const { user, role } = personOf(core, id)
  const next = change.roleId === undefined ? role : roleOf(core, change.roleId)
  mayManage(viewer, role.base)
  // Otherwise an admin would step out of a role or group that forbids them something.
  if (viewer.role.base !== 'owner' && viewer.user.id === id) throw new Problem('forbidden')
  mayHandOut(core, viewer, next, change.groupIds ?? [])
  // Otherwise nobody could repair a provider that is down.
  if (next.base === 'owner' && !user.passwordHash) {
    throw new Problem('conflict', { detail: 'no_password' })
  }
  const stops = next.base !== 'owner' || change.state === 'blocked'
  if (role.base === 'owner' && user.state === 'active' && stops) keepsAnOwner(core, id)
  if (change.groupIds) checkGroups(core, change.groupIds)
  core.db.transaction((tx) => {
    tx.update(users)
      .set({ roleId: next.id, state: change.state ?? user.state })
      .where(eq(users.id, id))
      .run()
    if (change.groupIds) {
      tx.delete(groupMembers).where(eq(groupMembers.userId, id)).run()
      const rows = [...new Set(change.groupIds)].map((groupId) => ({ groupId, userId: id }))
      if (rows.length > 0) tx.insert(groupMembers).values(rows).run()
    }
  })
  if (change.state === 'blocked') endSessionsOf(core, id)
}

export function removePerson(core: Core, viewer: Viewer, id: string): void {
  const { role } = personOf(core, id)
  mayManage(viewer, role.base)
  if (role.base === 'owner') keepsAnOwner(core, id)
  core.db.delete(users).where(eq(users.id, id)).run()
}

function clearFactors({ db }: Core, id: string): void {
  db.transaction((tx) => {
    tx.delete(passkeys).where(eq(passkeys.userId, id)).run()
    tx.delete(totpSecrets).where(eq(totpSecrets.userId, id)).run()
    tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, id)).run()
  })
}

/** For a lost phone. Whoever was signed in with it is signed out. */
export function resetFactors(core: Core, viewer: Viewer, id: string): void {
  mayManage(viewer, personOf(core, id).role.base)
  clearFactors(core, id)
  endSessionsOf(core, id)
}

/** Signs somebody else out on one of their devices. */
export function endSessionOf(core: Core, viewer: Viewer, userId: string, id: string): void {
  mayManage(viewer, personOf(core, userId).role.base)
  if (!listSessions(core, userId).some((session) => session.id === id)) {
    throw new Problem('not_found')
  }
  endSession(core, id)
}

/* Invitations. */

export interface NewInvitation {
  displayName: string
  roleId: string
  groupIds: string[]
}

function writeInvitation(core: Core, who: NewInvitation & { userId?: string }): string {
  const token = randomBytes(32).toString('base64url')
  const now = core.now().getTime()
  core.db
    .insert(invitations)
    .values({
      ...who,
      id: randomUUIDv7(),
      tokenHash: hashOf(token),
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + invitationHours * 60 * 60 * 1000).toISOString(),
    })
    .run()
  // Behind a #, so that no server on the way writes it into its log.
  return `${core.origin.origin}/invitation#${token}`
}

export function invite(core: Core, viewer: Viewer, who: NewInvitation): string {
  mayHandOut(core, viewer, roleOf(core, who.roleId), who.groupIds)
  checkGroups(core, who.groupIds)
  return writeInvitation(core, who)
}

/** A new way in for somebody who lost password and second factor. The old one ends with its use. */
export function inviteBack(core: Core, viewer: Viewer | 'console', id: string): string {
  const { user, role } = personOf(core, id)
  // Whoever holds the link can become this person.
  if (viewer !== 'console') mayHandOut(core, viewer, role, groupsOf(core, id))
  core.db.delete(invitations).where(eq(invitations.userId, id)).run()
  const { displayName, roleId } = user
  return writeInvitation(core, { displayName, roleId, groupIds: [], userId: id })
}

const openInvitation = ({ now }: Core) =>
  and(isNull(invitations.usedAt), gt(invitations.expiresAt, now().toISOString()))

export const listInvitations = (core: Core) =>
  core.db
    .select()
    .from(invitations)
    .where(and(openInvitation(core), isNull(invitations.userId)))
    .all()
    .map(({ id, displayName, roleId, groupIds, createdAt, expiresAt }) => ({
      ...{ id, displayName, roleId, groupIds, createdAt, expiresAt },
    }))

export function withdraw(core: Core, viewer: Viewer, id: string): void {
  const found = core.db.select().from(invitations).where(eq(invitations.id, id)).get()
  if (!found) throw new Problem('not_found')
  mayManage(viewer, roleOf(core, found.roleId).base)
  core.db.delete(invitations).where(eq(invitations.id, id)).run()
}

export function readInvitation(core: Core, token: string) {
  const found = core.db
    .select()
    .from(invitations)
    .where(and(eq(invitations.tokenHash, hashOf(token)), openInvitation(core)))
    .get()
  // Used, too old, withdrawn or invented: the page says the same for all of them.
  if (!found) throw new Problem('not_found')
  return found
}

export async function acceptInvitation(
  core: Core,
  visitor: Visitor,
  given: { token: string; name: string; password: string; language: Language },
): Promise<string> {
  const { db } = core
  const invitation = readInvitation(core, given.token)
  const role = roleOf(core, invitation.roleId)
  const account = signInName(given.name)
  const isFree = () => {
    const other = db.select().from(users).where(eq(users.name, account)).get()
    if (other && other.id !== invitation.userId) throw new Problem('conflict', { detail: 'name' })
  }
  isFree()
  if (!isGoodEnough(given.password, given.name)) {
    throw new Problem('invalid', { detail: 'password' })
  }
  const passwordHash = await hashPassword(given.password)
  const at = core.now().toISOString()
  const id = invitation.userId ?? randomUUIDv7()
  db.transaction((tx) => {
    const { changes } = tx
      .update(invitations)
      .set({ usedAt: at })
      .where(and(eq(invitations.id, invitation.id), openInvitation(core)))
      .run()
    // Withdrawn or used in another window while the password was being hashed.
    if (changes === 0) throw new Problem('not_found')
    isFree()
    const { language } = given
    const who = { name: account, displayName: given.name, passwordHash, language }
    if (invitation.userId) {
      tx.update(users).set(who).where(eq(users.id, id)).run()
      // Whoever had taken over the account may have linked their own.
      tx.delete(identities).where(eq(identities.userId, id)).run()
      return
    }
    tx.insert(users)
      .values({ ...who, id, roleId: role.id, createdAt: at })
      .run()
    // A group may have been deleted since.
    const still = tx.select().from(groups).where(inArray(groups.id, invitation.groupIds)).all()
    if (still.length > 0) {
      tx.insert(groupMembers)
        .values(still.map((group) => ({ groupId: group.id, userId: id })))
        .run()
    }
  })
  if (invitation.userId) {
    clearFactors(core, id)
    endSessionsOf(core, id)
  }
  const { secondFactor } = getSetting(core, networkSettings)[visitor.zone]
  const stage = role.factorDemanded || secondFactor === 'always' ? 'factor' : 'full'
  return createSession(core, { ...visitor, userId: id, stage, method: 'password' })
}

/* Roles, groups and rights. */

export function copyRole(core: Core, from: string, name: string): string {
  const { base, factorDemanded } = roleOf(core, from)
  if (base === 'owner') throw new Problem('conflict')
  const id = randomUUIDv7()
  core.db.transaction((tx) => {
    tx.insert(roles).values({ id, name, base, factorDemanded }).run()
    const own = tx.select().from(grants).where(eq(grants.roleId, from)).all()
    for (const grant of own) {
      tx.insert(grants)
        .values({ ...grant, id: randomUUIDv7(), roleId: id })
        .run()
    }
  })
  return id
}

export function changeRole(
  core: Core,
  id: string,
  change: { name?: string | undefined; factorDemanded?: boolean | undefined },
): void {
  const role = roleOf(core, id)
  // The names of the four are translated. Whoever manages others always has a second factor.
  if (change.name !== undefined && role.name === null) throw new Problem('conflict')
  if (change.factorDemanded === false && (role.base === 'owner' || role.base === 'admin')) {
    throw new Problem('conflict')
  }
  const { name = role.name, factorDemanded = role.factorDemanded } = change
  core.db.update(roles).set({ name, factorDemanded }).where(eq(roles.id, id)).run()
}

export function removeRole(core: Core, id: string): void {
  if (roleOf(core, id).name === null) throw new Problem('conflict')
  const used = core.db.select().from(users).where(eq(users.roleId, id)).get()
  // A sign-in provider may hand it out.
  const given = core.db
    .select()
    .from(identityProviders)
    .all()
    .some(
      ({ newPeopleRoleId, roleByGroup }) =>
        newPeopleRoleId === id || roleByGroup.some(({ roleId }) => roleId === id),
    )
  if (used || given) throw new Problem('conflict', { detail: 'in_use' })
  core.db.delete(roles).where(eq(roles.id, id)).run()
}

export type NewGrant = Omit<Grant, 'id'>

export function addGrant(core: Core, viewer: Viewer, grant: NewGrant): string {
  const { roleId, groupId, userId } = grant
  if (roleId !== null && roleOf(core, roleId).base === 'owner') throw new Problem('conflict')
  if (groupId !== null) checkGroups(core, [groupId])
  if (userId !== null) mayManage(viewer, personOf(core, userId).role.base)
  if (!mayGive(viewer.rights, grant)) throw new Problem('forbidden')
  const id = randomUUIDv7()
  core.db
    .insert(grants)
    .values({ ...grant, id })
    .run()
  return id
}

export function removeGrant(core: Core, viewer: Viewer, id: string): void {
  const grant = core.db.select().from(grants).where(eq(grants.id, id)).get()
  if (!grant) throw new Problem('not_found')
  // Otherwise an admin would lift what was forbidden to them.
  if (grant.effect === 'never' && !mayGive(viewer.rights, { ...grant, effect: 'allow' })) {
    throw new Problem('forbidden')
  }
  core.db.delete(grants).where(eq(grants.id, id)).run()
}

/** The eyes of a role or a person, borrowed by an admin: `role:guest`, `person:<id>`. */
export function viewAs(core: Core, viewer: Viewer, as: string): Viewer {
  if (viewer.role.base !== 'owner' && viewer.role.base !== 'admin') throw new Problem('forbidden')
  const [kind, id = ''] = as.split(':', 2)
  if (kind === 'person') {
    const { user, role } = personOf(core, id)
    mayManage(viewer, role.base)
    const rights = rightsOf(core, { userId: id, role })
    return { ...viewer, user, role, rights, viewingAs: true }
  }
  if (kind !== 'role') throw new Problem('invalid')
  const role = roleOf(core, id)
  mayManage(viewer, role.base)
  return { ...viewer, role, rights: rightsOf(core, { role }), viewingAs: true }
}

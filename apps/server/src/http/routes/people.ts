import type { Apps } from '../../core/apps.ts'
import {
  grant,
  group,
  invitation,
  languages,
  newGrant,
  newInvitation,
  ownSession,
  passwordInput,
  person,
  personName,
  role,
  sessionState,
  type OwnActivity,
} from '@let-there-be/shared'
import { eq, inArray } from 'drizzle-orm'
import { randomUUIDv7 } from 'node:crypto'
import { z } from 'zod'
import {
  acceptInvitation,
  addGrant,
  changePerson,
  changeRole,
  copyRole,
  endSessionOf,
  invite,
  inviteBack,
  listInvitations,
  listPeople,
  readInvitation,
  removeGrant,
  removePerson,
  removeRole,
  resetFactors,
  withdraw,
} from '../../core/people.ts'
import { deviceOf, findSession, listSessions } from '../../core/sessions.ts'
import { grants, groups, invitations, roles, users } from '../../db/schema.ts'
import { Problem } from '../../problem.ts'
import { writeCookie, type Cookies } from '../access.ts'
import { addRoute, type Logged, type Routes } from '../route.ts'
import { describe, nothing, recordArrival } from './session.ts'

const byId = z.strictObject({ id: z.string().max(64) })
const made = z.strictObject({ id: z.string() })
const link = z.strictObject({ link: z.url() })
const label = z.string().trim().min(1).max(60)
const token = z.string().length(43)

export function peopleRoutes(
  routes: Routes,
  { cookies, apps }: { cookies: Cookies; apps: Apps },
): void {
  const { core } = routes
  const { db } = core

  /* Names for the activity log. Whoever is not there has none: the attempt is still written down. */
  const displayNameOf = (id: string) =>
    db.select().from(users).where(eq(users.id, id)).get()?.displayName
  const groupNames = (ids: readonly string[]) =>
    db
      .select()
      .from(groups)
      .where(inArray(groups.id, [...ids]))
      .all()
      .map(({ name }) => name)
      .join(', ')
  /** The page translates the names of the built-in ones. */
  const describeRole = (id: string): Logged['details'] => {
    const role = db.select().from(roles).where(eq(roles.id, id)).get()
    if (!role) return {}
    return role.name === null ? { builtInRole: role.base } : { role: role.name }
  }
  const describeGrant = (
    kind: OwnActivity,
    given: z.output<typeof newGrant> | undefined,
  ): Logged => {
    if (!given) return { kind }
    const { app, area, action, object, effect, roleId, groupId, userId } = given
    return {
      kind,
      thing: userId ? displayNameOf(userId) : groupId ? groupNames([groupId]) : undefined,
      details: {
        ...(roleId && describeRole(roleId)),
        ...{ app, action, effect },
        ...(area && { area }),
        ...(object && { object }),
      },
    }
  }
  const stateChanges = { active: 'person.unblocked', blocked: 'person.blocked' } as const

  addRoute(routes, {
    method: 'GET',
    path: '/api/people',
    access: 'admin',
    reply: z.strictObject({ people: z.array(person), invitations: z.array(invitation) }),
    handle: () => ({ people: listPeople(core), invitations: listInvitations(core) }),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/people/:id',
    log: ({ params, body }) => ({
      kind: body.state ? stateChanges[body.state] : 'person.changed',
      thing: displayNameOf(params.id),
      details: {
        ...(body.roleId !== undefined && describeRole(body.roleId)),
        ...(body.groupIds && { groups: groupNames(body.groupIds) }),
      },
    }),
    access: 'admin',
    params: byId,
    body: person.pick({ roleId: true, state: true, groupIds: true }).partial(),
    reply: nothing,
    handle: ({ viewer, params, body }) => {
      changePerson(core, viewer, params.id, body)
      return {}
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/people/:id',
    log: ({ params }) => ({ kind: 'person.removed', thing: displayNameOf(params.id) }),
    confirm: {
      action: 'person.remove',
      level: 3,
      object: ({ params }) => params.id,
      nameOf: displayNameOf,
    },
    access: 'admin',
    fresh: true,
    params: byId,
    reply: nothing,
    handle: ({ viewer, params }) => {
      removePerson(core, viewer, params.id)
      return {}
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/people/:id/factors',
    log: ({ params }) => ({ kind: 'person.factors_reset', thing: displayNameOf(params.id) }),
    confirm: {
      action: 'person.reset_factors',
      level: 2,
      object: ({ params }) => params.id,
      nameOf: displayNameOf,
    },
    access: 'admin',
    fresh: true,
    params: byId,
    reply: nothing,
    handle: ({ viewer, params }) => {
      resetFactors(core, viewer, params.id)
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/people/:id/way-back',
    log: ({ params }) => ({ kind: 'person.way_back', thing: displayNameOf(params.id) }),
    access: 'admin',
    fresh: true,
    params: byId,
    reply: link,
    handle: ({ viewer, params }) => ({ link: inviteBack(core, viewer, params.id) }),
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/people/:id/sessions',
    access: 'admin',
    params: byId,
    reply: z.strictObject({ sessions: z.array(ownSession) }),
    handle: ({ viewer, params }) => ({
      sessions: listSessions(core, params.id, viewer.session.id),
    }),
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/people/:id/sessions/:session',
    log: ({ params }) => ({
      kind: 'device.signed_out',
      thing: displayNameOf(params.id),
      details: { device: deviceOf(core, params.id, params.session) },
    }),
    access: 'admin',
    params: byId.extend({ session: z.string().max(64) }),
    reply: nothing,
    handle: ({ viewer, params }) => {
      endSessionOf(core, viewer, params.id, params.session)
      return {}
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/invitations',
    log: ({ body }) => ({
      kind: 'person.invited',
      thing: body.displayName,
      details: { ...describeRole(body.roleId), groups: groupNames(body.groupIds) },
    }),
    access: 'admin',
    body: newInvitation,
    reply: link,
    handle: ({ viewer, body }) => ({ link: invite(core, viewer, body) }),
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/invitations/:id',
    log: ({ params }) => ({
      kind: 'invitation.withdrawn',
      thing: db.select().from(invitations).where(eq(invitations.id, params.id)).get()?.displayName,
    }),
    access: 'admin',
    params: byId,
    reply: nothing,
    handle: ({ viewer, params }) => {
      withdraw(core, viewer, params.id)
      return {}
    },
  })
  // With the token in the body, because addresses end up in logs.
  addRoute(routes, {
    method: 'POST',
    path: '/api/invitation',
    log: false,
    access: 'anyone',
    body: z.strictObject({ token }),
    reply: z.strictObject({ displayName: z.string(), back: z.boolean() }),
    handle: ({ body }) => {
      const { displayName, userId } = readInvitation(core, body.token)
      return { displayName, back: userId !== null }
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/invitation/accept',
    log: false,
    access: 'anyone',
    body: z.strictObject({
      token,
      name: personName,
      password: passwordInput,
      language: z.enum(languages),
    }),
    reply: sessionState,
    handle: async ({ body, visitor, request, reply }) => {
      const session = await acceptInvitation(core, visitor, body)
      writeCookie(reply, cookies.session, session)
      const viewer = findSession(core, session, visitor.zone)
      recordArrival(core, visitor, 'invitation.accepted', viewer?.user.id)
      return describe(core, request, viewer)
    },
  })

  addRoute(routes, {
    method: 'GET',
    path: '/api/roles',
    access: 'admin',
    reply: z.strictObject({
      roles: z.array(role),
      groups: z.array(group),
      grants: z.array(grant),
    }),
    handle: () => ({
      roles: db.select().from(roles).all(),
      groups: db.select().from(groups).all(),
      grants: db.select().from(grants).all(),
    }),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/roles',
    log: ({ body }) => ({ kind: 'role.added', thing: body.name }),
    access: 'admin',
    body: z.strictObject({ from: z.string().max(64), name: label }),
    reply: made,
    handle: ({ body }) => ({ id: copyRole(core, body.from, body.name) }),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/roles/:id',
    log: ({ params, body }) => ({
      kind: 'role.changed',
      details: {
        ...describeRole(params.id),
        ...(body.name !== undefined && { newName: body.name }),
        factorDemanded: body.factorDemanded,
      },
    }),
    access: 'admin',
    params: byId,
    body: z.strictObject({ name: label, factorDemanded: z.boolean() }).partial(),
    reply: nothing,
    handle: ({ params, body }) => {
      changeRole(core, params.id, body)
      return {}
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/roles/:id',
    log: ({ params }) => ({ kind: 'role.removed', details: describeRole(params.id) }),
    access: 'admin',
    params: byId,
    reply: nothing,
    handle: ({ params }) => {
      removeRole(core, params.id)
      return {}
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/groups',
    log: ({ body }) => ({ kind: 'group.added', thing: body.name }),
    access: 'admin',
    body: z.strictObject({ name: label }),
    reply: made,
    handle: ({ body }) => {
      if (db.select().from(groups).where(eq(groups.name, body.name)).get()) {
        throw new Problem('conflict', { detail: 'name' })
      }
      const id = randomUUIDv7()
      db.insert(groups)
        .values({ id, ...body })
        .run()
      return { id }
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/groups/:id',
    log: ({ params }) => ({ kind: 'group.removed', thing: groupNames([params.id]) }),
    access: 'admin',
    params: byId,
    reply: nothing,
    handle: ({ viewer, params }) => {
      const inside = db.select().from(grants).where(eq(grants.groupId, params.id)).all()
      // Deleting a group must not lift what it forbids. Checked one by one, before anything goes.
      for (const { id, effect } of inside) if (effect === 'never') removeGrant(core, viewer, id)
      const { changes } = db.delete(groups).where(eq(groups.id, params.id)).run()
      if (changes === 0) throw new Problem('not_found')
      return {}
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/grants',
    log: ({ body }) => describeGrant('right.added', body),
    access: 'admin',
    body: newGrant,
    reply: made,
    handle: ({ viewer, body }) => {
      // A right for an app that comes later would wait for it unseen.
      if (!apps.hasPlaceFor(body)) throw new Problem('invalid', { detail: 'app' })
      return { id: addGrant(core, viewer, body) }
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/grants/:id',
    log: ({ params }) =>
      describeGrant(
        'right.removed',
        db.select().from(grants).where(eq(grants.id, params.id)).get(),
      ),
    access: 'admin',
    params: byId,
    reply: nothing,
    handle: ({ viewer, params }) => {
      removeGrant(core, viewer, params.id)
      return {}
    },
  })
}

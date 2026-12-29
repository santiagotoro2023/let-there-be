import {
  grant,
  group,
  invitation,
  languages,
  newGrant,
  newInvitation,
  passwordInput,
  person,
  personName,
  role,
  sessionState,
} from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { randomUUIDv7 } from 'node:crypto'
import { z } from 'zod'
import {
  acceptInvitation,
  addGrant,
  changePerson,
  changeRole,
  copyRole,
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
import { findSession } from '../../core/sessions.ts'
import { grants, groups, roles } from '../../db/schema.ts'
import { Problem } from '../../problem.ts'
import { writeCookie, type Cookies } from '../access.ts'
import { addRoute, type Routes } from '../route.ts'
import { describe, nothing } from './session.ts'

const byId = z.strictObject({ id: z.string().max(64) })
const made = z.strictObject({ id: z.string() })
const link = z.strictObject({ link: z.url() })
const label = z.string().trim().min(1).max(60)
const token = z.string().length(43)

export function peopleRoutes(routes: Routes, { cookies }: { cookies: Cookies }): void {
  const { core } = routes
  const { db } = core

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
    access: 'admin',
    fresh: true,
    params: byId,
    reply: link,
    handle: ({ viewer, params }) => ({ link: inviteBack(core, viewer, params.id) }),
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/invitations',
    access: 'admin',
    body: newInvitation,
    reply: link,
    handle: ({ viewer, body }) => ({ link: invite(core, viewer, body) }),
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/invitations/:id',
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
      return describe(core, request, findSession(core, session, visitor.zone))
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
    access: 'admin',
    body: z.strictObject({ from: z.string().max(64), name: label }),
    reply: made,
    handle: ({ body }) => ({ id: copyRole(core, body.from, body.name) }),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/roles/:id',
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
    access: 'admin',
    body: newGrant,
    reply: made,
    handle: ({ viewer, body }) => ({ id: addGrant(core, viewer, body) }),
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/grants/:id',
    access: 'admin',
    params: byId,
    reply: nothing,
    handle: ({ viewer, params }) => {
      removeGrant(core, viewer, params.id)
      return {}
    },
  })
}

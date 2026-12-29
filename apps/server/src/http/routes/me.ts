import { passwordInput } from '@let-there-be/shared'
import type { RegistrationResponseJSON } from '@simplewebauthn/server'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { changePassword } from '../../core/accounts.ts'
import {
  addPasskey,
  factorsOf,
  makeRecoveryCodes,
  removeApp,
  startApp,
  startPasskey,
  useAppCode,
} from '../../core/factors.ts'
import { endSession, endSessionsOf, renewSession, type Viewer } from '../../core/sessions.ts'
import { passkeys, sessions } from '../../db/schema.ts'
import { Problem } from '../../problem.ts'
import { writeCookie, type Cookies } from '../access.ts'
import { addRoute, type Routes } from '../route.ts'
import { authenticator, nothing } from './session.ts'

const byId = z.strictObject({ id: z.string().max(1400) })
const keyName = z.string().trim().min(1).max(60)

/** What people do with their own account: second factors, password, sessions. */
export function ownAccountRoutes(routes: Routes, { cookies }: { cookies: Cookies }): void {
  const { core } = routes
  const { db } = core

  /** Whoever the role demands a second factor from keeps at least one. */
  const keepsOne = ({ user, role }: Viewer, without: 'app' | 'passkey') => {
    const { passkeys: keys, app } = factorsOf(core, user.id)
    const left = without === 'app' ? keys : keys - 1 + Number(app)
    if (role.factorDemanded && left < 1) throw new Problem('conflict', { detail: 'last_factor' })
    return left > 0
  }

  addRoute(routes, {
    method: 'GET',
    path: '/api/me/factors',
    access: 'enrolling',
    reply: z.strictObject({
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
    }),
    handle: ({ viewer: { user } }) => ({
      ...factorsOf(core, user.id),
      passkeys: db
        .select()
        .from(passkeys)
        .where(eq(passkeys.userId, user.id))
        .all()
        .map(({ id, name, createdAt, lastUsedAt }) => ({ id, name, createdAt, lastUsedAt })),
    }),
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/me/passkeys/question',
    access: 'enrolling',
    fresh: true,
    reply: z.strictObject({ id: z.uuid(), options: z.looseObject({ challenge: z.string() }) }),
    handle: async ({ viewer, request }) => {
      if (request.headers.host !== core.origin.host) throw new Problem('conflict')
      return { ...(await startPasskey(core, viewer.user)) }
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/me/passkeys',
    access: 'enrolling',
    fresh: true,
    body: z.strictObject({
      id: z.uuid(),
      name: keyName,
      response: authenticator<RegistrationResponseJSON>(),
    }),
    reply: nothing,
    handle: async ({ viewer, body, reply }) => {
      await addPasskey(core, viewer.user.id, body)
      // Made with a fingerprint, a face or a PIN a second ago: as good as signing in with it.
      const proven = { method: 'passkey', provenAt: core.now().toISOString() } as const
      writeCookie(reply, cookies.session, renewSession(core, viewer.session.id, proven))
      return {}
    },
  })

  addRoute(routes, {
    method: 'PATCH',
    path: '/api/me/passkeys/:id',
    access: 'person',
    params: byId,
    body: z.strictObject({ name: keyName }),
    reply: nothing,
    handle: ({ viewer, params, body }) => {
      const own = and(eq(passkeys.id, params.id), eq(passkeys.userId, viewer.user.id))
      const { changes } = db.update(passkeys).set(body).where(own).run()
      if (changes === 0) throw new Problem('not_found')
      return {}
    },
  })

  addRoute(routes, {
    method: 'DELETE',
    path: '/api/me/passkeys/:id',
    access: 'person',
    fresh: true,
    params: byId,
    reply: nothing,
    handle: ({ viewer, params }) => {
      const own = and(eq(passkeys.id, params.id), eq(passkeys.userId, viewer.user.id))
      if (!db.select().from(passkeys).where(own).get()) throw new Problem('not_found')
      keepsOne(viewer, 'passkey')
      db.delete(passkeys).where(own).run()
      return {}
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/me/app',
    access: 'enrolling',
    fresh: true,
    reply: z.strictObject({ key: z.string(), address: z.string() }),
    handle: ({ viewer }) => startApp(core, viewer.user),
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/me/app/code',
    access: 'enrolling',
    fresh: true,
    body: z.strictObject({ code: z.string().max(20) }),
    reply: nothing,
    handle: ({ viewer, body, reply }) => {
      if (!useAppCode(core, viewer.user.id, body.code, true)) throw new Problem('wrong')
      const { session } = viewer
      const method =
        session.method === 'password'
          ? 'password+code'
          : session.method === 'sso'
            ? 'sso+factor'
            : session.method
      writeCookie(reply, cookies.session, renewSession(core, session.id, { method }))
      return {}
    },
  })

  addRoute(routes, {
    method: 'DELETE',
    path: '/api/me/app',
    access: 'person',
    fresh: true,
    reply: nothing,
    handle: ({ viewer }) => {
      if (!factorsOf(core, viewer.user.id).app) throw new Problem('not_found')
      keepsOne(viewer, 'app')
      removeApp(core, viewer.user.id)
      return {}
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/me/recovery-codes',
    access: 'enrolling',
    fresh: true,
    reply: z.strictObject({ codes: z.array(z.string()) }),
    handle: ({ viewer: { user } }) => {
      const { passkeys: keys, app } = factorsOf(core, user.id)
      if (keys === 0 && !app) throw new Problem('conflict')
      return { codes: makeRecoveryCodes(core, user.id) }
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/me/enrolled',
    access: 'enrolling',
    reply: nothing,
    handle: ({ viewer: { user, session }, reply }) => {
      const { passkeys: keys, app, recoveryCodes } = factorsOf(core, user.id)
      if ((keys === 0 && !app) || recoveryCodes === 0) throw new Problem('conflict')
      writeCookie(reply, cookies.session, renewSession(core, session.id, { stage: 'full' }))
      return {}
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/me/password',
    access: 'person',
    fresh: true,
    body: z.strictObject({ password: passwordInput }),
    reply: nothing,
    handle: async ({ viewer, body, reply }) => {
      const token = await changePassword(core, viewer, body.password)
      writeCookie(reply, cookies.session, token)
      return {}
    },
  })

  const own = z.strictObject({
    id: z.string(),
    device: z.string(),
    address: z.string(),
    zone: z.string(),
    createdAt: z.string(),
    lastUsedAt: z.string(),
    current: z.boolean(),
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/me/sessions',
    access: 'person',
    reply: z.strictObject({ sessions: z.array(own) }),
    handle: ({ viewer }) => ({
      sessions: db
        .select()
        .from(sessions)
        .where(and(eq(sessions.userId, viewer.user.id), eq(sessions.stage, 'full')))
        .all()
        .map(({ id, device, address, zone, createdAt, lastUsedAt }) => ({
          ...{ id, device, address, zone, createdAt, lastUsedAt },
          current: id === viewer.session.id,
        })),
    }),
  })

  addRoute(routes, {
    method: 'DELETE',
    path: '/api/me/sessions/:id',
    access: 'person',
    params: byId,
    reply: nothing,
    handle: ({ viewer, params }) => {
      const found = db
        .select()
        .from(sessions)
        .where(and(eq(sessions.id, params.id), eq(sessions.userId, viewer.user.id)))
        .get()
      if (!found) throw new Problem('not_found')
      endSession(core, found.id)
      return {}
    },
  })

  addRoute(routes, {
    method: 'DELETE',
    path: '/api/me/sessions',
    access: 'person',
    reply: nothing,
    handle: ({ viewer }) => {
      endSessionsOf(core, viewer.user.id, viewer.session.id)
      return {}
    },
  })
}

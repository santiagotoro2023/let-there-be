import {
  languages,
  passwordInput,
  personName,
  sessionState,
  type SessionState,
} from '@let-there-be/shared'
import type { AuthenticationResponseJSON } from '@simplewebauthn/server'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { isIP } from 'node:net'
import { z } from 'zod'
import {
  createOwner,
  hasPeople,
  proveAgain,
  signInWithCode,
  signInWithPasskey,
  signInWithPassword,
  type SetupCode,
} from '../../core/accounts.ts'
import type { Core } from '../../core/core.ts'
import { askForPasskey, factorsOf } from '../../core/factors.ts'
import { endSession, findSession, type Viewer } from '../../core/sessions.ts'
import { getSetting, networkSettings } from '../../core/settings.ts'
import { Problem } from '../../problem.ts'
import { readCookie, writeCookie, type Cookies } from '../access.ts'
import { addRoute, type Routes } from '../route.ts'

export const nothing = z.strictObject({})
/** What the authenticator says. Checked by the WebAuthn library, here only that it is something. */
export const authenticator = <Answer extends { id: string }>() =>
  z.custom<Answer>((value) => z.looseObject({ id: z.string() }).safeParse(value).success)
const passkeyAnswer = z.strictObject({
  id: z.uuid(),
  response: authenticator<AuthenticationResponseJSON>(),
})

/** Passkeys belong to the name of the app and need HTTPS. Not when opened by address. */
const passkeysWork = ({ origin }: Core, { headers }: FastifyRequest): boolean =>
  !isIP(origin.hostname.replaceAll(/[[\]]/g, '')) && headers.host === origin.host

export function describe(core: Core, request: FastifyRequest, viewer?: Viewer): SessionState {
  const common = { passkeys: passkeysWork(core, request), zone: request.visitor.zone }
  if (!viewer) return { ...common, state: hasPeople(core) ? 'signed_out' : 'setup' }
  const { session, user, role, zone } = viewer
  if (session.stage === 'code') return { ...common, state: 'code' }
  const { id, name, displayName, language } = user
  return {
    ...common,
    state: session.stage === 'factor' ? 'factor' : 'signed_in',
    me: {
      ...{ id, name, displayName, language },
      role: { id: role.id, name: role.name, base: role.base },
      factors: viewer.viewingAs
        ? { passkeys: 0, app: false, recoveryCodes: 0 }
        : factorsOf(core, id),
      hasPassword: user.passwordHash !== null,
      viewingAs: viewer.viewingAs,
      factorDemanded:
        role.factorDemanded || getSetting(core, networkSettings)[zone].secondFactor === 'always',
    },
  }
}

export function sessionRoutes(
  routes: Routes,
  { cookies, setupCode }: { cookies: Cookies; setupCode: SetupCode },
): void {
  const { core } = routes

  /** Puts the new token into the browser and says what comes next. */
  const signedIn = (request: FastifyRequest, reply: FastifyReply, token: string): SessionState => {
    writeCookie(reply, cookies.session, token)
    return describe(core, request, findSession(core, token, request.visitor.zone))
  }

  addRoute(routes, {
    method: 'GET',
    path: '/api/session',
    access: 'anyone',
    reply: sessionState,
    handle: ({ request, viewer }) => describe(core, request, viewer),
  })

  addRoute(routes, {
    method: 'GET',
    path: '/api/setup',
    access: 'anyone',
    reply: z.strictObject({ codeEntered: z.boolean() }),
    handle: ({ request }) => {
      if (hasPeople(core)) throw new Problem('not_found')
      return { codeEntered: setupCode.has(readCookie(request, cookies.setup)) }
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/setup/code',
    access: 'anyone',
    body: z.strictObject({ code: z.string().max(40) }),
    reply: nothing,
    handle: ({ body, visitor, reply }) => {
      writeCookie(reply, cookies.setup, setupCode.enter(core, visitor, body.code))
      return {}
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/setup/owner',
    access: 'anyone',
    body: z.strictObject({
      name: personName,
      password: passwordInput,
      language: z.enum(languages),
    }),
    reply: sessionState,
    handle: async ({ body, visitor, request, reply }) => {
      if (!setupCode.has(readCookie(request, cookies.setup))) throw new Problem('forbidden')
      return signedIn(request, reply, await createOwner(core, visitor, body))
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/session',
    access: 'anyone',
    body: z.strictObject({ name: z.string().max(200), password: passwordInput }),
    reply: sessionState,
    handle: async ({ body, visitor, viewer, request, reply }) => {
      const token = await signInWithPassword(core, visitor, body)
      if (viewer) endSession(core, viewer.session.id)
      return signedIn(request, reply, token)
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/session/code',
    access: 'code',
    body: z.strictObject({ code: z.string().max(40) }),
    reply: sessionState,
    handle: ({ body, visitor, viewer, request, reply }) =>
      signedIn(request, reply, signInWithCode(core, visitor, viewer, body.code)),
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/session/passkey/question',
    access: 'anyone',
    reply: z.strictObject({ id: z.uuid(), options: z.looseObject({ challenge: z.string() }) }),
    handle: async ({ request }) => {
      if (!passkeysWork(core, request)) throw new Problem('conflict')
      return { ...(await askForPasskey(core)) }
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/session/passkey',
    access: 'anyone',
    body: passkeyAnswer,
    reply: sessionState,
    handle: async ({ body, visitor, viewer, request, reply }) => {
      const token = await signInWithPasskey(core, visitor, body)
      if (viewer) endSession(core, viewer.session.id)
      return signedIn(request, reply, token)
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/session/proof',
    access: 'person',
    body: z.union([
      z.strictObject({ password: passwordInput }),
      z.strictObject({ code: z.string().max(40) }),
      z.strictObject({ passkey: passkeyAnswer }),
    ]),
    reply: sessionState,
    handle: async ({ body, visitor, viewer, request, reply }) =>
      signedIn(request, reply, await proveAgain(core, visitor, viewer, body)),
  })

  addRoute(routes, {
    method: 'DELETE',
    path: '/api/session',
    access: 'anyone',
    reply: sessionState,
    handle: ({ viewer, request, reply }) => {
      if (viewer) endSession(core, viewer.session.id)
      writeCookie(reply, cookies.session, undefined)
      return describe(core, request)
    },
  })
}

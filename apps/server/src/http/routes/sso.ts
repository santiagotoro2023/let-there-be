import {
  identityProvider,
  identityProviderChange,
  newIdentityProvider,
  sessionState,
} from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import type { FastifyReply } from 'fastify'
import { z } from 'zod'
import { lookAtCertificate } from '../../core/http.ts'
import { endSession, findSession, type Viewer } from '../../core/sessions.ts'
import {
  addProvider,
  changeProvider,
  comeBack,
  listProviders,
  removeProvider,
  setOut,
  unlink,
  type Purpose,
} from '../../core/sso.ts'
import { identities, identityProviders } from '../../db/schema.ts'
import { Problem } from '../../problem.ts'
import { readCookie, writeCookie, type Cookies } from '../access.ts'
import { addRoute, type Routes } from '../route.ts'
import { describe, nothing, recordArrival } from './session.ts'

const byId = z.strictObject({ id: z.string().max(64) })
const provider = z.strictObject({ provider: z.string().max(64) })
const kinds = { 'sign-in': 'sign_in', link: 'link.added', proof: 'proof' } as const
const goThere = z.strictObject({ url: z.url() })

export function ssoRoutes(routes: Routes, { cookies }: { cookies: Cookies }): void {
  const { core } = routes
  const { db } = core

  const nameOf = (id: string) =>
    db.select().from(identityProviders).where(eq(identityProviders.id, id)).get()?.name

  /** The browser goes to the provider. Only the one that set out can come back. */
  const go = async (reply: FastifyReply, providerId: string, purpose: Purpose, viewer?: Viewer) => {
    const { url, token } = await setOut(core, { providerId, purpose, ...(viewer && { viewer }) })
    writeCookie(reply, cookies.trip, token)
    return { url }
  }

  addRoute(routes, {
    method: 'GET',
    path: '/api/sso',
    access: 'anyone',
    reply: z.strictObject({
      providers: z.array(identityProvider.pick({ id: true, name: true })),
    }),
    handle: () => ({ providers: listProviders(core).map(({ id, name }) => ({ id, name })) }),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/sso/sign-in',
    log: false,
    access: 'anyone',
    body: provider,
    reply: goThere,
    handle: ({ body, reply }) => go(reply, body.provider, 'sign-in'),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/sso/proof',
    log: false,
    access: 'person',
    body: provider,
    reply: goThere,
    handle: ({ body, reply, viewer }) => go(reply, body.provider, 'proof', viewer),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/sso/link',
    log: false,
    access: 'person',
    fresh: true,
    body: provider,
    reply: goThere,
    handle: ({ body, reply, viewer }) => go(reply, body.provider, 'link', viewer),
  })
  // The provider sends the browser to a page of ours. That page calls this, so that coming back is
  // a write like every other, with our cookie and our origin.
  addRoute(routes, {
    method: 'POST',
    path: '/api/sso/back',
    log: false,
    access: 'anyone',
    body: z.strictObject({ search: z.string().max(8000) }),
    reply: z.strictObject({
      purpose: z.enum(['sign-in', 'link', 'proof']),
      session: sessionState,
    }),
    handle: async ({ body, visitor, viewer, request, reply }) => {
      const token = readCookie(request, cookies.trip)
      writeCookie(reply, cookies.trip, undefined)
      const { purpose, session } = await comeBack(core, visitor, viewer, { token, ...body }).catch(
        (error: unknown) => {
          const problem = error instanceof Problem ? error.body.code : 'internal'
          recordArrival(core, visitor, 'sign_in', viewer?.session.userId, problem)
          throw error
        },
      )
      if (purpose === 'sign-in' && viewer) endSession(core, viewer.session.id)
      writeCookie(reply, cookies.session, session)
      const next = findSession(core, session, visitor.zone)
      const state = describe(core, request, next)
      // Whoever still owes a code is not in yet. The route for the code writes that line.
      if (state.state !== 'code') recordArrival(core, visitor, kinds[purpose], next?.user.id)
      return { purpose, session: state }
    },
  })

  addRoute(routes, {
    method: 'GET',
    path: '/api/me/links',
    access: 'person',
    reply: z.strictObject({
      links: z.array(z.strictObject({ id: z.string(), name: z.string(), createdAt: z.string() })),
    }),
    handle: ({ viewer }) => ({
      links: db
        .select({
          id: identityProviders.id,
          name: identityProviders.name,
          createdAt: identities.createdAt,
        })
        .from(identities)
        .innerJoin(identityProviders, eq(identities.providerId, identityProviders.id))
        .where(eq(identities.userId, viewer.user.id))
        .all(),
    }),
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/me/links/:id',
    log: ({ params }) => ({ kind: 'link.removed', thing: nameOf(params.id) }),
    access: 'person',
    fresh: true,
    params: byId,
    reply: nothing,
    handle: ({ viewer, params }) => {
      unlink(core, viewer.user.id, params.id)
      return {}
    },
  })

  addRoute(routes, {
    method: 'GET',
    path: '/api/identity-providers',
    access: 'admin',
    reply: z.strictObject({ providers: z.array(identityProvider), returnAddress: z.string() }),
    handle: () => ({
      providers: listProviders(core),
      returnAddress: `${core.origin.origin}/sign-in/back`,
    }),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/identity-providers',
    log: ({ body }) => ({ kind: 'provider.added', thing: body.name }),
    access: 'admin',
    fresh: true,
    body: newIdentityProvider,
    reply: z.strictObject({ id: z.string() }),
    handle: async ({ viewer, body }) => ({ id: await addProvider(core, viewer, body) }),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/identity-providers/:id',
    log: ({ params }) => ({ kind: 'provider.changed', thing: nameOf(params.id) }),
    access: 'admin',
    fresh: true,
    params: byId,
    body: identityProviderChange,
    reply: nothing,
    handle: async ({ viewer, params, body }) => {
      await changeProvider(core, viewer, params.id, body)
      return {}
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/identity-providers/:id',
    log: ({ params }) => ({ kind: 'provider.removed', thing: nameOf(params.id) }),
    confirm: { action: 'provider.remove', level: 2, object: ({ params }) => params.id, nameOf },
    access: 'admin',
    fresh: true,
    params: byId,
    reply: nothing,
    handle: ({ params }) => {
      removeProvider(core, params.id)
      return {}
    },
  })

  addRoute(routes, {
    method: 'POST',
    path: '/api/certificate',
    log: false,
    access: 'admin',
    body: z.strictObject({ address: z.url({ protocol: /^https$/ }) }),
    reply: z.strictObject({
      ...{ fingerprint: z.string(), subject: z.string(), validTo: z.string() },
      trusted: z.boolean(),
    }),
    handle: ({ body }) => lookAtCertificate(new URL(body.address), core.allowLocal),
  })
}

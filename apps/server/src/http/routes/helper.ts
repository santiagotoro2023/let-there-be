import {
  chatSummary,
  confirmationHeader,
  helperSettings,
  helperTry,
  helperView,
  newHelperChat,
} from '@let-there-be/shared'
import { z } from 'zod'
import type { Actions } from '../../core/actions.ts'
import type { Chats } from '../../core/chats.ts'
import { useToken } from '../../core/confirm.ts'
import type { Helper } from '../../core/helper.ts'
import { Problem } from '../../problem.ts'
import { addRoute, type Routes } from '../route.ts'
import { nothing } from './session.ts'

const step = z.strictObject({ id: z.uuid(), step: z.uuid() })

/** The helper beside every page (docs/HELPER.md). Its conversations are chats like the others. */
export function helperRoutes(
  routes: Routes,
  { helper, chats, actions }: { helper: Helper; chats: Chats; actions: Actions },
): void {
  const { core } = routes
  addRoute(routes, {
    method: 'GET',
    path: '/api/helper',
    access: 'admin',
    reply: helperView,
    handle: () => helper.view(),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/helper',
    log: ({ body: { app, model } }) => ({
      kind: 'helper.changed',
      ...(app !== null && { details: { app, model: model ?? '' } }),
    }),
    access: 'admin',
    body: helperSettings,
    reply: nothing,
    handle: async ({ body }) => {
      await helper.change(body)
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/helper/trials',
    // It asks a question and changes nothing.
    log: false,
    access: 'admin',
    body: helperTry,
    reply: z.strictObject({ id: z.string() }),
    handle: async ({ viewer, body }) => {
      await helper.look(body.app, body.model)
      return { id: chats.beginTrial(viewer, body) }
    },
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/helper/chats',
    access: 'person',
    query: z.strictObject({
      search: z.string().max(200).optional(),
      count: z.coerce.number().int().min(1).max(5000).default(100),
    }),
    reply: z.strictObject({ chats: z.array(chatSummary), more: z.boolean() }),
    handle: ({ viewer, query }) => chats.list(viewer, undefined, query),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/helper/chats',
    log: false,
    access: 'person',
    bodyLimit: 2 * 1024 * 1024,
    body: newHelperChat,
    reply: z.strictObject({ id: z.string() }),
    handle: ({ viewer, body }) => ({ id: chats.beginHelp(viewer, body) }),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/chats/:id/proposals/:step/run',
    log: async ({ viewer, params: { id, step: which } }) => {
      const { app, action, input, by } = chats.proposalOf(viewer, id, which)
      const { deed, name: thing } = await actions.plan(viewer, app, action, input)
      return { kind: deed.action, app, thing, proposedBy: by }
    },
    access: 'person',
    params: step,
    reply: nothing,
    handle: async ({ viewer, params: { id, step: which }, request, visitor }) => {
      const { app, action, input } = chats.proposalOf(viewer, id, which)
      // Everything anew: what they may do can have changed since it was proposed.
      const { level, deed, isAllowed } = await actions.plan(viewer, app, action, input)
      if (!isAllowed || level === 3) throw new Problem('forbidden')
      if (level === 2) useToken(core, viewer, request.headers[confirmationHeader], deed)
      const place = { id, step: which }
      await chats.decide(viewer, place, () =>
        actions.run(viewer, app, action, input, visitor.address),
      )
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/chats/:id/proposals/:step/cancel',
    log: false,
    access: 'person',
    params: step,
    reply: nothing,
    handle: async ({ viewer, params: { id, step: which } }) => {
      await chats.decide(viewer, { id, step: which })
      return {}
    },
  })
}

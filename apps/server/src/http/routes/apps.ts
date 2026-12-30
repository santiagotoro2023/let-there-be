import {
  app as shown,
  appChange,
  appSettings,
  checkAddress,
  checkedAddress,
  confirmationHeader,
  newApp,
} from '@let-there-be/shared'
import { Readable } from 'node:stream'
import { z } from 'zod'
import type { Actions } from '../../core/actions.ts'
import type { Apps } from '../../core/apps.ts'
import { useToken } from '../../core/confirm.ts'
import { Problem } from '../../problem.ts'
import { mayDoLevel, mustBeFresh } from '../access.ts'
import { addRoute, type Routes } from '../route.ts'

const params = z.strictObject({ id: z.string().max(64) })
const name = z.string().max(100)
const done = z.strictObject({})

/** For files of any size: they pass through and are never whole in memory. */
const passing = 'application/x-passing-through'

/** The connected apps (docs/CONNECTORS.md). */
export function appRoutes(routes: Routes, apps: Apps, actions: Actions): void {
  const { core } = routes
  routes.app.addContentTypeParser(passing, (_request, file, done) => {
    done(null, file)
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/apps',
    access: 'person',
    reply: z.strictObject({ apps: z.array(shown) }),
    handle: ({ viewer }) => ({ apps: apps.list(viewer) }),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/apps/check',
    // Only looks. What is then added is written down.
    log: false,
    access: 'admin',
    body: checkAddress,
    reply: checkedAddress,
    handle: ({ body: { address, fingerprint } }) => apps.check(address, fingerprint),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/apps',
    log: ({ body }) => ({
      ...{ kind: 'app.added', app: apps.idFor(body), thing: body.name },
      details: { address: body.address },
    }),
    access: 'admin',
    body: newApp,
    reply: z.strictObject({ id: z.string() }),
    handle: async ({ viewer, body }) => {
      // A key that is wrong is said while somebody still has it in front of them.
      if (body.credentials) await apps.tryOut(body)
      return { id: apps.add(viewer, body) }
    },
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/apps/:id/settings',
    access: 'admin',
    params,
    reply: appSettings,
    handle: ({ viewer, params: { id } }) => apps.settingsOf(viewer, id),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/apps/:id',
    log: ({ viewer, params: { id }, body: { name, address } }) => ({
      ...{ kind: 'app.changed', app: id, thing: apps.nameFor(viewer, id) },
      details: { newName: name, address },
    }),
    access: 'admin',
    params,
    body: appChange,
    reply: done,
    handle: ({ viewer, params: { id }, body }) => {
      apps.change(viewer, id, body)
      return {}
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/apps/:id',
    log: ({ viewer, params: { id } }) => ({
      ...{ kind: 'app.removed', app: id, thing: apps.nameFor(viewer, id) },
    }),
    confirm: {
      action: 'app.remove',
      level: 3,
      object: ({ params: { id } }) => id,
      nameOf: (id, viewer) => apps.nameFor(viewer, id),
    },
    access: 'admin',
    fresh: true,
    params,
    reply: done,
    handle: ({ viewer, params: { id } }) => {
      apps.remove(viewer, id)
      return {}
    },
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/apps/:id/reads/:read',
    access: 'person',
    params: z.strictObject({ ...params.shape, read: name }),
    query: z.record(z.string(), z.string().max(1000)),
    // Every read says itself what it answers, and the core holds it to that.
    reply: z.unknown(),
    handle: ({ viewer, params: { id, read }, query }) => actions.read(viewer, id, read, query),
  })
  // The same for a question that is too long for an address, or that nobody should find in a log.
  addRoute(routes, {
    method: 'POST',
    path: '/api/apps/:id/reads/:read',
    log: false,
    access: 'person',
    params: z.strictObject({ ...params.shape, read: name }),
    body: z.record(z.string(), z.unknown()),
    reply: z.unknown(),
    handle: ({ viewer, params: { id, read }, body }) => actions.read(viewer, id, read, body),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/apps/:id/files/:action',
    log: async ({ viewer, params: { id, action }, query }) => {
      const { deed, name: thing } = await actions.plan(viewer, id, action, query)
      return { kind: deed.action, app: id, thing }
    },
    access: 'person',
    params: z.strictObject({ ...params.shape, action: name }),
    query: z.record(z.string(), z.string().max(1000)),
    body: z.instanceof(Readable),
    reply: z.strictObject({ task: z.string() }),
    handle: async ({ viewer, params: { id, action }, query, body, request, reply }) => {
      const { level, isAllowed } = await actions.plan(viewer, id, action, query)
      // There is no question with a file.
      if (!isAllowed || level > 1) throw new Problem('forbidden')
      const size = Number(request.headers['content-length'])
      if (!Number.isSafeInteger(size) || size <= 0) throw new Problem('invalid', { detail: 'file' })
      const gone = new AbortController()
      reply.raw.once('close', () => {
        if (!reply.raw.writableFinished) gone.abort()
      })
      return actions.take(viewer, id, action, {
        ...{ input: query, signal: gone.signal },
        file: { size, stream: body },
      })
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/apps/:id/actions/:action',
    log: async ({ viewer, params: { id, action }, body }) => {
      const { deed, name: thing } = await actions.plan(viewer, id, action, body)
      return { kind: deed.action, app: id, thing }
    },
    access: 'person',
    params: z.strictObject({ ...params.shape, action: name }),
    body: z.record(z.string(), z.unknown()),
    reply: z.strictObject({ task: z.string().optional(), told: z.string().optional() }),
    handle: async ({ viewer, params: { id, action }, body, request, visitor }) => {
      const { level, deed, isAllowed } = await actions.plan(viewer, id, action, body)
      if (!isAllowed) throw new Problem('forbidden')
      if (level > 1) {
        // Here and not only where it is confirmed: they may be somewhere else by now.
        if (level === 3) {
          mayDoLevel(core, viewer, level)
          mustBeFresh(core, viewer)
        }
        useToken(core, viewer, request.headers[confirmationHeader], deed)
      }
      return actions.run(viewer, id, action, body, visitor.address)
    },
  })
}

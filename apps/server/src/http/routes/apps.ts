import {
  app as shown,
  appChange,
  appSettings,
  checkAddress,
  checkedAddress,
  newApp,
} from '@let-there-be/shared'
import { z } from 'zod'
import type { Apps } from '../../core/apps.ts'
import { addRoute, type Routes } from '../route.ts'

const params = z.strictObject({ id: z.string().max(64) })
const done = z.strictObject({})

/** The connected apps (docs/CONNECTORS.md). */
export function appRoutes(routes: Routes, apps: Apps): void {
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
    handle: ({ viewer, body }) => ({ id: apps.add(viewer, body) }),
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
}

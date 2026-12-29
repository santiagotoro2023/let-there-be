import { updateView, updateWatch } from '@let-there-be/shared'
import { z } from 'zod'
import type { Updates } from '../../core/updates.ts'
import { addRoute, type Routes } from '../route.ts'
import { nothing } from './session.ts'

/** The ID is the version. */
const params = z.strictObject({ id: z.string().max(20) })

/** The update of Let There Be itself (D35). */
export function updateRoutes(routes: Routes, updates: Updates): void {
  addRoute(routes, {
    method: 'GET',
    path: '/api/updates',
    access: 'admin',
    reply: updateView,
    handle: () => updates.view(),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/updates',
    log: ({ body: { watch } }) => ({ kind: 'updates.changed', details: { watch } }),
    access: 'admin',
    body: updateWatch,
    reply: nothing,
    handle: ({ body: { watch } }) => {
      updates.setWatch(watch)
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/updates/look',
    log: false,
    access: 'admin',
    reply: updateView,
    handle: async () => {
      await updates.look()
      return updates.view()
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/updates/:id/install',
    log: ({ params: { id } }) => ({ kind: 'update.asked', thing: id }),
    confirm: {
      ...{ action: 'update.install', level: 2 },
      object: ({ params: { id } }) => id,
      nameOf: (id) => id,
    },
    access: 'owner',
    fresh: true,
    params,
    reply: nothing,
    handle: ({ params: { id } }) => {
      updates.install(id)
      return {}
    },
  })
}

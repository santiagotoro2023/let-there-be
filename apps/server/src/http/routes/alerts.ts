import { alertsView, mute } from '@let-there-be/shared'
import { z } from 'zod'
import { alertOf, muteAlert, readAlerts } from '../../core/alerts.ts'
import { addRoute, type Routes } from '../route.ts'

const params = z.strictObject({ id: z.string().max(100) })
const done = z.strictObject({})

/** What needs attention (docs/SCREENS.md section 7). Everybody mutes for themselves. */
export function alertRoutes(routes: Routes): void {
  const { core } = routes
  addRoute(routes, {
    method: 'GET',
    path: '/api/alerts',
    access: 'person',
    reply: alertsView,
    handle: ({ viewer }) => readAlerts(core, viewer),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/alerts/:id/mute',
    log: ({ params: { id }, body: { hours }, viewer }) => {
      const { app, thing } = alertOf(core, viewer, id)
      return { kind: 'alert.muted', thing: thing || (app ?? ''), details: { hours } }
    },
    access: 'person',
    params,
    body: mute,
    reply: done,
    handle: ({ viewer, params: { id }, body: { hours } }) => {
      muteAlert(core, viewer, id, hours)
      return {}
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/alerts/:id/mute',
    log: ({ params: { id }, viewer }) => {
      const { app, thing } = alertOf(core, viewer, id)
      return { kind: 'alert.unmuted', thing: thing || (app ?? '') }
    },
    access: 'person',
    params,
    reply: done,
    handle: ({ viewer, params: { id } }) => {
      muteAlert(core, viewer, id)
      return {}
    },
  })
}

import { activityChoices, activityFilter, activityPage } from '@let-there-be/shared'
import { readActivity, readChoices } from '../../core/activity.ts'
import { addRoute, type Routes } from '../route.ts'

/** Who did what (docs/SCREENS.md section 8). Only to read: entries come from the actions. */
export function activityRoutes(routes: Routes): void {
  const { core } = routes
  addRoute(routes, {
    method: 'GET',
    path: '/api/activity',
    access: 'person',
    query: activityFilter,
    reply: activityPage,
    handle: ({ viewer, query }) => readActivity(core, viewer, query),
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/activity/choices',
    access: 'person',
    reply: activityChoices,
    handle: ({ viewer }) => readChoices(core, viewer),
  })
}

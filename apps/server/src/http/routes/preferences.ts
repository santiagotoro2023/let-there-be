import {
  defaultsChange,
  everyonesDefaults,
  ownPreferencesChange,
  preferences,
  uploadsIn,
  type PreferencesChange,
} from '@let-there-be/shared'
import { z } from 'zod'
import {
  changeDefaults,
  changePreferences,
  readDefaults,
  rememberTour,
  undoPreferences,
} from '../../core/preferences.ts'
import type { Viewer } from '../../core/sessions.ts'
import { maySeeUpload } from '../../core/uploads.ts'
import { Problem } from '../../problem.ts'
import { addRoute, type Routes } from '../route.ts'
import { nothing } from './session.ts'

/** How people arrange things for themselves, and what everybody begins with. */
export function preferenceRoutes(routes: Routes): void {
  const { core } = routes
  const mayShow = (viewer: Viewer, { background, ownApps, looks }: PreferencesChange): boolean =>
    uploadsIn({
      ...(background && { background }),
      ...(ownApps && { ownApps }),
      ...(looks && { looks }),
    }).every((id) => maySeeUpload(core, viewer, id))

  addRoute(routes, {
    method: 'PATCH',
    path: '/api/me/preferences',
    // A colour of one's own is nobody's business, and there would be a line for every drag.
    log: false,
    access: 'person',
    body: ownPreferencesChange,
    reply: nothing,
    handle: ({ viewer, body }) => {
      if (!mayShow(viewer, body)) throw new Problem('invalid', { detail: 'picture' })
      changePreferences(core, viewer, body)
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/me/preferences/undo',
    log: false,
    access: 'person',
    reply: nothing,
    handle: ({ viewer }) => {
      undoPreferences(core, viewer)
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/me/preferences/check',
    log: false,
    access: 'person',
    // A file that somebody chose. The browser shows what it would change before it sends it.
    body: z.strictObject({ preferences: z.record(z.string().max(100), z.unknown()) }),
    reply: z.strictObject({ preferences, unusable: z.array(z.string()) }),
    handle: ({ viewer, body }) => {
      const all = Object.entries(body.preferences)
      const good = all.filter(([key, value]) => {
        const read = preferences.safeParse({ [key]: value })
        // A picture stays in the installation in which somebody has uploaded it.
        return read.success && mayShow(viewer, read.data)
      })
      return {
        preferences: preferences.parse(Object.fromEntries(good)),
        unusable: all.filter((one) => !good.includes(one)).map(([key]) => key),
      }
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/me/toured',
    log: false,
    access: 'person',
    reply: nothing,
    handle: ({ viewer }) => {
      rememberTour(core, viewer)
      return {}
    },
  })

  addRoute(routes, {
    method: 'GET',
    path: '/api/defaults',
    access: 'admin',
    reply: everyonesDefaults,
    handle: () => readDefaults(core),
  })
  addRoute(routes, {
    method: 'PATCH',
    path: '/api/defaults',
    log: 'defaults.changed',
    access: 'admin',
    body: defaultsChange,
    reply: nothing,
    handle: ({ viewer, body }) => {
      if (!mayShow(viewer, body.preferences ?? {})) {
        throw new Problem('invalid', { detail: 'picture' })
      }
      changeDefaults(core, body)
      return {}
    },
  })
}

import { confirmation } from '@let-there-be/shared'
import { z } from 'zod'
import type { Actions } from '../../core/actions.ts'
import { giveToken } from '../../core/confirm.ts'
import { Problem } from '../../problem.ts'
import { authorise, mayDoLevel, mustBeFresh } from '../access.ts'
import { addRoute, type Routes } from '../route.ts'

/** Somebody has read the dialog and clicked (docs/SECURITY.md section 7). */
export function confirmationRoutes(routes: Routes, actions: Actions): void {
  const { app, core } = routes
  addRoute(routes, {
    method: 'POST',
    path: '/api/confirmations',
    // The action itself writes the line, whether it works or not.
    log: false,
    access: 'person',
    body: confirmation,
    reply: z.strictObject({ token: z.string() }),
    handle: async ({ viewer, request, body: { action, object, typed = '' } }) => {
      const ofApp = await actions.toConfirm(viewer, { action, object })
      if (ofApp) {
        if (ofApp.level > 1) mayDoLevel(core, viewer, ofApp.level === 3 ? 3 : 2)
        if (ofApp.level === 3) {
          mustBeFresh(core, viewer)
          if (typed.trim() !== ofApp.name) throw new Problem('invalid', { detail: 'typed' })
        }
        return { token: giveToken(core, viewer, { action, object }) }
      }
      const wanted = app.confirmable.get(action)
      if (!wanted) throw new Problem('not_found')
      // The same door as the action itself. Otherwise names could be guessed here.
      authorise(core, request, wanted.access, wanted.fresh)
      mayDoLevel(core, viewer, wanted.level)
      if (wanted.level === 3) {
        const name = wanted.nameOf(object, viewer)
        if (name === undefined) throw new Problem('not_found')
        if (typed.trim() !== name) throw new Problem('invalid', { detail: 'typed' })
      }
      return { token: giveToken(core, viewer, { action, object }) }
    },
  })
}

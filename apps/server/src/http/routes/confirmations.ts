import { confirmation } from '@let-there-be/shared'
import { z } from 'zod'
import { giveToken } from '../../core/confirm.ts'
import { Problem } from '../../problem.ts'
import { authorise, mayDoLevel } from '../access.ts'
import { addRoute, type Routes } from '../route.ts'

/** Somebody has read the dialog and clicked (docs/SECURITY.md section 7). */
export function confirmationRoutes(routes: Routes): void {
  const { app, core } = routes
  addRoute(routes, {
    method: 'POST',
    path: '/api/confirmations',
    // The action itself writes the line, whether it works or not.
    log: false,
    access: 'person',
    body: confirmation,
    reply: z.strictObject({ token: z.string() }),
    handle: ({ viewer, request, body: { action, object, typed = '' } }) => {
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

import { uploadId, uploadKind } from '@let-there-be/shared'
import { z } from 'zod'
import { keepUpload, ownUploads, readUpload, removeUpload } from '../../core/uploads.ts'
import { addRoute, type Routes } from '../route.ts'
import { nothing } from './session.ts'

const params = z.strictObject({ id: uploadId })
const query = z.strictObject({ kind: uploadKind })

/** Pictures of one's own: backgrounds and icons (docs/SECURITY.md section 9). */
export function uploadRoutes(routes: Routes): void {
  const { app, core } = routes
  // As it is, without a form around it: there is only ever one file and nothing beside it.
  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer' },
    (_request, body, done) => {
      done(null, body)
    },
  )

  addRoute(routes, {
    method: 'GET',
    path: '/api/me/uploads',
    access: 'person',
    query,
    reply: z.strictObject({ uploads: z.array(uploadId) }),
    handle: ({ viewer, query: { kind } }) => ({ uploads: ownUploads(core, viewer, kind) }),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/me/uploads',
    log: false,
    access: 'person',
    bodyLimit: 10 * 1024 * 1024,
    query,
    body: z.instanceof(Buffer),
    reply: z.strictObject({ id: uploadId }),
    handle: async ({ viewer, query: { kind }, body }) => ({
      id: await keepUpload(core, viewer, kind, body),
    }),
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/me/uploads/:id',
    log: false,
    access: 'person',
    params,
    reply: nothing,
    handle: ({ viewer, params: { id } }) => {
      removeUpload(core, viewer, id)
      return {}
    },
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/uploads/:id',
    access: 'person',
    params,
    reply: z.instanceof(Buffer),
    handle: async ({ viewer, params: { id }, reply }) => {
      const picture = await readUpload(core, viewer, id)
      // Never changes under its name. Only for this person, so not in a cache in between.
      reply.header('cache-control', 'private, max-age=31536000, immutable').type('image/webp')
      return picture
    },
  })
}

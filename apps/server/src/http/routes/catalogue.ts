import { catalogueEntry } from '@let-there-be/shared'
import { z } from 'zod'
import { readCatalogue } from '../../core/catalogue.ts'
import { addRoute, type Routes } from '../route.ts'

/** "Add app": everything that can be added. */
export function catalogueRoutes(routes: Routes): void {
  const apps = readCatalogue()
  addRoute(routes, {
    method: 'GET',
    path: '/api/catalogue',
    access: 'admin',
    reply: z.strictObject({ apps: z.array(catalogueEntry) }),
    handle: () => ({ apps }),
  })
}

import { task, taskDetails } from '@let-there-be/shared'
import { z } from 'zod'
import type { Tasks } from '../../core/tasks.ts'
import { addRoute, type Routes } from '../route.ts'

const params = z.strictObject({ id: z.string().max(100) })
const done = z.strictObject({})

/** Long jobs: what runs, what failed, and what to do about it. */
export function taskRoutes(routes: Routes, tasks: Tasks): void {
  addRoute(routes, {
    method: 'GET',
    path: '/api/tasks',
    access: 'person',
    reply: z.strictObject({ tasks: z.array(task) }),
    handle: ({ viewer }) => ({ tasks: tasks.list(viewer) }),
  })
  addRoute(routes, {
    method: 'GET',
    path: '/api/tasks/:id',
    access: 'person',
    params,
    reply: taskDetails,
    handle: ({ viewer, params: { id } }) => tasks.read(viewer, id),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/tasks/:id/repeat',
    log: ({ params: { id } }) => ({ kind: 'task.repeated', thing: tasks.nameOf(id) }),
    access: 'admin',
    params,
    reply: done,
    handle: ({ params: { id } }) => {
      tasks.repeat(id)
      return {}
    },
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/tasks/:id',
    log: ({ params: { id } }) => ({ kind: 'task.undone', thing: tasks.nameOf(id) }),
    confirm: {
      action: 'task.undo',
      level: 2,
      object: ({ params: { id } }) => id,
      nameOf: (id) => tasks.nameOf(id),
    },
    access: 'admin',
    params,
    reply: done,
    handle: ({ params: { id } }) => {
      tasks.undo(id)
      return {}
    },
  })
}

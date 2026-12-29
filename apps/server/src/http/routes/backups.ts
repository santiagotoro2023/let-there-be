import { backupsView } from '@let-there-be/shared'
import { z } from 'zod'
import {
  backupName,
  backupPlace,
  backupTask,
  listBackups,
  makeBackup,
  removeBackup,
  runningBackup,
} from '../../core/backup.ts'
import type { Wish } from '../../core/restore.ts'
import type { Tasks } from '../../core/tasks.ts'
import { Problem } from '../../problem.ts'
import { addRoute, type Routes } from '../route.ts'
import { nothing } from './session.ts'

const params = z.strictObject({ id: z.string().max(40) })

export interface Restorer {
  /** Gets everything ready beside the running app. */
  prepare: (wish: Wish) => Promise<void>
  /** Stops, exchanges the files and starts again. */
  restart: () => void
}

/** Backups of Let There Be itself (docs/SECURITY.md section 14). */
export function backupRoutes(routes: Routes, tasks: Tasks, restorer: Restorer): void {
  const { core } = routes
  let isRestoring = false

  addRoute(routes, {
    method: 'GET',
    path: '/api/backups',
    access: 'admin',
    reply: backupsView,
    handle: async () => ({
      ...{ backups: await listBackups(core.backupDir), folder: core.backupDir },
      ...{ ...backupPlace(core), running: runningBackup(core) },
    }),
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/backups',
    log: 'backup.made',
    access: 'admin',
    reply: z.strictObject({ task: z.string() }),
    handle: ({ viewer }) => ({
      // Two clicks, one backup.
      task:
        runningBackup(core) ?? tasks.begin(backupTask, { reason: 'manual' }, viewer.session.userId),
    }),
  })
  addRoute(routes, {
    method: 'DELETE',
    path: '/api/backups/:id',
    log: ({ params: { id } }) => ({ kind: 'backup.removed', thing: backupName(id) }),
    confirm: {
      ...{ action: 'backup.remove', level: 3 },
      object: ({ params: { id } }) => id,
      nameOf: backupName,
    },
    access: 'admin',
    fresh: true,
    params,
    reply: nothing,
    handle: async ({ params: { id } }) => {
      await removeBackup(core, id)
      return {}
    },
  })
  addRoute(routes, {
    method: 'POST',
    path: '/api/backups/:id/restore',
    log: ({ params: { id } }) => ({ kind: 'backup.restored', thing: backupName(id) }),
    confirm: {
      ...{ action: 'backup.restore', level: 3 },
      object: ({ params: { id } }) => id,
      nameOf: backupName,
    },
    access: 'owner',
    fresh: true,
    params,
    reply: nothing,
    handle: async ({ viewer, visitor, reply, params: { id } }) => {
      if (isRestoring) throw new Problem('conflict', { detail: 'running' })
      isRestoring = true
      try {
        const { userId } = viewer.session
        await restorer.prepare({ id, userId, from: visitor.zone, address: visitor.address })
        // The way back, if this was the wrong one.
        await makeBackup(core, 'restore')
      } catch (error) {
        isRestoring = false
        throw error
      }
      // The browser gets its answer first.
      reply.raw.once('close', restorer.restart)
      return {}
    },
  })
}

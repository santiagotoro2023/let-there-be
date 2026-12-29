import { existsSync } from 'node:fs'
import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { inArray } from 'drizzle-orm'
import type { Logger } from 'pino'
import { ConfigError, type Config } from '../config.ts'
import { MigrationError, openDatabase } from '../db/open.ts'
import { sessions, tasks, taskSteps, users } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import { record } from './activity.ts'
import { backupName, databaseName, isWhole, readList } from './backup.ts'
import type { Core } from './core.ts'
import { openKeys } from './keys.ts'

/*
 * In two parts. Everything that can go wrong happens beside the running app, in a folder of its
 * own: copying, checking, bringing an old database up to date, finding the key. What is left for
 * the moment without a server is to exchange the files, and that can be interrupted at any point.
 */

const migrations = join(import.meta.dirname, '../../migrations')
const folderOf = ({ dataDir }: Pick<Config, 'dataDir'>) => join(dataDir, 'restoring')
const ready = 'ready'

/** Who wants it, for the activity log of the database that comes back. */
export interface Wish {
  id: string
  userId: string | null
  from: 'console' | Parameters<typeof record>[1]['from']
  address?: string
}

type Places = Pick<Config, 'dataDir' | 'backupDir' | 'masterKeys' | 'origin'>

/** Puts the backup beside the present data, checked and ready to run. Changes nothing yet. */
export async function prepareRestore(places: Places, log: Logger, wish: Wish): Promise<void> {
  const { backupDir, masterKeys, origin } = places
  const list = await readList(backupDir, wish.id)
  if (!list) throw new Problem('not_found')
  if (!(await isWhole(backupDir, wish.id))) throw new Problem('conflict', { detail: 'damaged' })
  const folder = folderOf(places)
  await rm(folder, { recursive: true, force: true })
  await mkdir(join(folder, 'uploads'), { recursive: true, mode: 0o700 })
  try {
    for (const { name } of list.files) {
      await copyFile(join(backupDir, wish.id, name), join(folder, name))
    }
    const db = await openDatabase({ file: join(folder, databaseName), migrations })
    try {
      const { vault } = openKeys(db, masterKeys)
      const core: Core = {
        ...{ db, vault, log, origin, backupDir, uploadsDir: join(folder, 'uploads') },
        ...{ now: () => new Date(), allowLocal: false },
      }
      db.transaction((tx) => {
        // Somebody may have signed out since, or lost a computer.
        tx.delete(sessions).run()
        // What was half done on that day has long ended in another way. Nobody goes on with it
        // without looking.
        const active = ['running', 'undoing'] as const
        const endedAt = core.now().toISOString()
        const problem = { code: 'conflict' as const, detail: 'restored', undoing: false }
        tx.update(taskSteps)
          .set({ state: 'failed', endedAt })
          .where(inArray(taskSteps.state, ['running']))
          .run()
        tx.update(tasks)
          .set({ state: 'failed', problem, endedAt })
          .where(inArray(tasks.state, [...active]))
          .run()
      })
      const known = db.select({ id: users.id }).from(users).all()
      record(core, {
        userId: known.some(({ id }) => id === wish.userId) ? wish.userId : null,
        kind: 'backup.restored',
        thing: backupName(wish.id),
        from: wish.from,
        ...(wish.address !== undefined && { address: wish.address }),
      })
    } finally {
      db.$client.close()
    }
    await writeFile(join(folder, ready), wish.id, { mode: 0o600, flush: true })
  } catch (error) {
    await rm(folder, { recursive: true, force: true })
    if (error instanceof ConfigError) throw new Problem('conflict', { detail: 'key' })
    if (error instanceof MigrationError) {
      log.warn({ err: error }, 'this backup cannot be restored')
      throw new Problem('unsupported_version')
    }
    throw error
  }
}

/** Exchanges the files, if there is something to exchange. Nobody may have the database open. */
export async function finishRestore(places: Pick<Config, 'dataDir'>): Promise<boolean> {
  const { dataDir } = places
  const folder = folderOf(places)
  if (!existsSync(join(folder, ready))) {
    // Interrupted while it was being prepared. The present data was never touched.
    await rm(folder, { recursive: true, force: true })
    return false
  }
  // Each step looks whether it was done already.
  if (existsSync(join(folder, 'uploads'))) {
    await rm(join(dataDir, 'uploads'), { recursive: true, force: true })
    await rename(join(folder, 'uploads'), join(dataDir, 'uploads'))
  }
  if (existsSync(join(folder, databaseName))) {
    const file = join(dataDir, databaseName)
    // They belong to the old file. SQLite would mix them into the new one.
    for (const beside of ['-wal', '-shm']) await rm(file + beside, { force: true })
    await rename(join(folder, databaseName), file)
  }
  await rm(folder, { recursive: true, force: true })
  return true
}

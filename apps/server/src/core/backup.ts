import { createHash } from 'node:crypto'
import { createReadStream, existsSync, statfsSync, statSync } from 'node:fs'
import { chmod, copyFile, mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { brand, backupReasons, type Backup, type BackupReason } from '@let-there-be/shared'
import Database from 'better-sqlite3'
import { and, eq, inArray, min } from 'drizzle-orm'
import { z } from 'zod'
import { tasks as taskTable, users } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import { raise, resolve } from './alerts.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import type { Job } from './schedule.ts'
import { administrates } from './sessions.ts'
import type { TaskKind, Tasks } from './tasks.ts'
import { version } from './version.ts'

/* docs/SECURITY.md section 14. One folder per backup, with a list of what is in it. */

export const databaseName = 'let-there-be.db'
const listName = 'backup.json'
const partial = '.partial-'
const hour = 60 * 60_000
const day = 24 * hour

/** Older than this is a reason to worry, and to keep the internet out. */
export const tooOldMs = 26 * hour
const dailies = 14
const weeklies = 8
/** Copies that `db/open.ts` makes before it changes the tables. */
const keptCopies = 3

const listSchema = z.strictObject({
  format: z.literal(1),
  version: z.string(),
  createdAt: z.iso.datetime(),
  reason: z.enum(backupReasons),
  files: z.array(
    z.strictObject({
      // Becomes part of a path, and somebody could have written into the list.
      name: z.string().regex(/^(?:let-there-be\.db|uploads\/[\w-]{1,60}\.webp)$/),
      size: z.int().min(0),
      sha256: z.hex().length(64),
    }),
  ),
})
export type BackupList = z.infer<typeof listSchema>

const idShape = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/
const idOf = (time: Date): string => time.toISOString().replaceAll(/[:.]/g, '-')

const two = (number: number): string => String(number).padStart(2, '0')
const dayOf = (time: Date): string =>
  `${String(time.getFullYear())}-${two(time.getMonth() + 1)}-${two(time.getDate())}`
/** The Monday of its week. */
const weekOf = (time: Date): string => {
  const monday = new Date(time)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return dayOf(monday)
}
const nameOf = (createdAt: string): string => {
  const time = new Date(createdAt)
  return `${dayOf(time)} ${two(time.getHours())}:${two(time.getMinutes())}`
}

/** Until the disk has it, not only the memory. */
async function settle(path: string): Promise<void> {
  const handle = await open(path, 'r')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

async function hashOf(file: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const part of createReadStream(file)) hash.update(part as Buffer)
  return hash.digest('hex')
}

/** The list of one, if there is one that this version can read. */
export async function readList(backupDir: string, id: string): Promise<BackupList | undefined> {
  if (!idShape.test(id)) return undefined
  try {
    const text = await readFile(join(backupDir, id, listName), 'utf8')
    return listSchema.safeParse(JSON.parse(text)).data
  } catch {
    return undefined
  }
}

/** Newest first. The folder is what counts: after a restore, the database would not know them all. */
export async function listBackups(backupDir: string): Promise<Backup[]> {
  const names = await readdir(backupDir).catch(() => [])
  const found = names.filter((name) => idShape.test(name)).sort((a, b) => (a < b ? 1 : -1))
  const all = await Promise.all(
    found.map(async (id) => {
      const list = await readList(backupDir, id)
      if (!list) return []
      const { createdAt, reason, version: from, files } = list
      const size = files.reduce((sum, file) => sum + file.size, 0)
      return [{ id, name: nameOf(createdAt), createdAt, reason, version: from, size }]
    }),
  )
  return all.flat()
}

/** Whether every file is there as it was written. */
export async function isWhole(backupDir: string, id: string): Promise<boolean> {
  const list = await readList(backupDir, id)
  if (!list?.files.some(({ name }) => name === databaseName)) return false
  try {
    for (const { name, size, sha256 } of list.files) {
      const file = join(backupDir, id, name)
      if ((await stat(file)).size !== size || (await hashOf(file)) !== sha256) return false
    }
    return true
  } catch {
    return false
  }
}

/** Whether SQLite finds everything in order in it. */
function isSound(file: string): boolean {
  const client = new Database(file, { readonly: true, fileMustExist: true })
  try {
    return (
      client.pragma('integrity_check', { simple: true }) === 'ok' &&
      (client.pragma('foreign_key_check') as unknown[]).length === 0
    )
  } catch {
    return false
  } finally {
    client.close()
  }
}

/**
 * Copies everything that Let There Be itself has to remember. Gives back the ID.
 * The folder gets its name at the very end, so what has one is complete.
 */
export async function makeBackup(
  core: Core,
  reason: BackupReason,
  { taskId, say = () => undefined }: { taskId?: string; say?: (line: string) => void } = {},
): Promise<string> {
  const { db, backupDir, uploadsDir, now } = core
  const time = now()
  const id = idOf(time)
  const folder = join(backupDir, partial + id)
  await mkdir(join(folder, 'uploads'), { recursive: true, mode: 0o700 })
  try {
    const { size } = statSync(db.$client.name)
    const { bavail, bsize } = statfsSync(backupDir)
    // Full disks break more than the backup.
    if (bavail * bsize < size * 2) throw new Problem('conflict', { detail: 'space' })

    const file = join(folder, databaseName)
    // In small pieces, while the app goes on working.
    await db.$client.backup(file)
    await chmod(file, 0o600)
    const copy = new Database(file)
    let pictures: string[]
    try {
      // One file, without others beside it.
      copy.pragma('journal_mode = DELETE')
      copy.pragma('foreign_keys = ON')
      // The task that makes this backup would otherwise be running in it for ever.
      if (taskId) copy.prepare('delete from tasks where id = ?').run(taskId)
      pictures = z
        .array(z.object({ id: z.string() }))
        .parse(copy.prepare('select id from uploads').all())
        .map((row) => `uploads/${row.id}.webp`)
    } finally {
      copy.close()
    }
    const names = [databaseName]
    for (const name of pictures) {
      try {
        await copyFile(join(uploadsDir, '..', name), join(folder, name))
        await chmod(join(folder, name), 0o600)
        names.push(name)
      } catch (error) {
        // Deleted in this moment, or missing already. No reason to be without a backup.
        core.log.warn({ err: error }, 'a picture is not in the backup')
        say(`${name} is missing`)
      }
    }
    const files: BackupList['files'] = []
    for (const name of names) {
      const path = join(folder, name)
      await settle(path)
      files.push({ name, size: (await stat(path)).size, sha256: await hashOf(path) })
    }
    const list: BackupList = {
      ...{ format: 1, version, createdAt: time.toISOString(), reason, files },
    }
    const handle = await open(join(folder, listName), 'wx', 0o600)
    try {
      await handle.writeFile(`${JSON.stringify(list, null, 2)}\n`)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(folder, join(backupDir, id))
    await settle(backupDir)
    say(`${id}: ${String(files.length)} files`)
    return id
  } catch (error) {
    await rm(folder, { recursive: true, force: true })
    throw error
  }
}

/** Reads it once from the beginning to the end. A backup that nobody has looked at is a hope. */
export async function checkBackup({ backupDir }: Pick<Core, 'backupDir'>, id: string) {
  const good = (await isWhole(backupDir, id)) && isSound(join(backupDir, id, databaseName))
  if (!good) throw new Problem('internal', { detail: 'damaged' })
}

/**
 * The newest of each of the last 14 days and of each of the last 8 weeks that have one, and
 * everything from the last day. Counted in backups, not in time: after a year without power, the
 * old ones are still there.
 */
export function toKeep(all: readonly Pick<Backup, 'id' | 'createdAt'>[], now: Date): Set<string> {
  const newestFirst = [...all].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const kept = new Set<string>()
  const days = new Set<string>()
  const weeks = new Set<string>()
  for (const { id, createdAt } of newestFirst) {
    const time = new Date(createdAt)
    if (now.getTime() - time.getTime() < day) kept.add(id)
    for (const [seen, key, most] of [
      [days, dayOf(time), dailies],
      [weeks, weekOf(time), weeklies],
    ] as const) {
      if (seen.has(key) || seen.size >= most) continue
      seen.add(key)
      kept.add(id)
    }
  }
  return kept
}

/** Throws away what is too old, and what was never finished. */
export async function tidyBackups({ backupDir, now }: Pick<Core, 'backupDir' | 'now'>) {
  const kept = toKeep(await listBackups(backupDir), now())
  const names = await readdir(backupDir)
  const copies = names.filter((name) => /^before-update-.*\.db$/.test(name)).sort()
  const old = [
    // One that cannot be read stays. Somebody may still get something out of it.
    ...(await listBackups(backupDir)).map(({ id }) => id).filter((id) => !kept.has(id)),
    ...copies.slice(0, -keptCopies),
    ...names.filter(
      (name) => name.startsWith(partial) && name < partial + idOf(new Date(now().getTime() - day)),
    ),
  ]
  for (const name of old) await rm(join(backupDir, name), { recursive: true, force: true })
  return old.length
}

const input = z.strictObject({ reason: z.enum(backupReasons) })
type Input = z.infer<typeof input>
const made = z.object({ copy: z.string() })

const tell = (core: Core) => {
  publish(core, ['/backups', '/networks'], (viewer) => administrates(core, viewer))
}

export const backupTask: TaskKind<Input> = {
  id: 'backup.own',
  input,
  thing: () => brand.name,
  lock: () => 'backup.own',
  steps: [
    {
      id: 'copy',
      run: ({ core, input: { reason }, taskId, say }) => makeBackup(core, reason, { taskId, say }),
    },
    {
      id: 'check',
      run: async ({ core, results }) => {
        await checkBackup(core, made.parse(results).copy)
      },
    },
    {
      id: 'tidy',
      run: async ({ core, say }) => {
        say(`${String(await tidyBackups(core))} old ones deleted`)
        await watchBackups.run(core, new AbortController().signal)
        tell(core)
      },
    },
  ],
}

/** The one that is waiting or running. */
export const runningBackup = ({ db }: Pick<Core, 'db'>): string | null =>
  db
    .select({ id: taskTable.id })
    .from(taskTable)
    .where(and(eq(taskTable.kind, backupTask.id), inArray(taskTable.state, ['running', 'undoing'])))
    .get()?.id ?? null

/** Every night, before the housekeeping. */
export const nightlyBackup = (tasks: Tasks): Job => ({
  id: 'backup',
  when: { at: [2, 30] },
  run: (core) => {
    if (runningBackup(core) === null) tasks.begin(backupTask, { reason: 'daily' }, null)
  },
})

export async function hasFreshBackup(core: Pick<Core, 'backupDir' | 'now'>): Promise<boolean> {
  const [newest] = await listBackups(core.backupDir)
  return newest !== undefined && core.now().getTime() - Date.parse(newest.createdAt) < tooOldMs
}

/** Looks at the folder itself, whatever the reason is that there is none. */
export const watchBackups: Job = {
  id: 'backup.age',
  when: { every: () => 10 * 60_000 },
  run: async (core) => {
    // On the first day there is nothing to miss.
    const since = core.db
      .select({ at: min(users.createdAt) })
      .from(users)
      .get()?.at
    const isYoung = !since || core.now().getTime() - Date.parse(since) < tooOldMs
    const cause = { key: 'backup.old', kind: 'backup_old', thing: brand.name }
    if (isYoung || (await hasFreshBackup(core))) resolve(core, cause.key)
    else raise(core, cause)
  },
}

export async function removeBackup(core: Core, id: string): Promise<void> {
  if (!idShape.test(id) || !(await readList(core.backupDir, id))) throw new Problem('not_found')
  await rm(join(core.backupDir, id), { recursive: true, force: true })
  tell(core)
}

/** What has to be typed. Undefined if there is no such backup. */
export const backupName = (id: string): string | undefined => {
  if (!idShape.test(id)) return undefined
  return nameOf(id.replace(/T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/, 'T$1:$2:$3.$4Z'))
}

export function backupPlace({ backupDir, db }: Core): { free: number; sameDisk: boolean } {
  // The folder itself is made with the first backup. Until then the one above says it.
  let place = backupDir
  while (!existsSync(place)) place = dirname(place)
  const { bavail, bsize } = statfsSync(place)
  return { free: bavail * bsize, sameDisk: statSync(place).dev === statSync(db.$client.name).dev }
}

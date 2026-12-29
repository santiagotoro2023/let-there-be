import { chmodSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { z } from 'zod'
import * as schema from './schema.ts'

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database }

export class MigrationError extends Error {
  override name = 'MigrationError'
}

/**
 * The database itself keeps the activity log (docs/SECURITY.md section 7): a mistake elsewhere in
 * the code cannot change a line, or lose one that is younger than a year. Written at every start,
 * because the tool that makes the migrations does not know triggers.
 */
const guards = `
  drop trigger if exists activity_is_final;
  create trigger activity_is_final before update on activity
    begin select raise(abort, 'the activity log cannot be changed'); end;
  drop trigger if exists activity_is_kept;
  create trigger activity_is_kept before delete on activity
    when old.at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-365 days')
    begin select raise(abort, 'the activity log is kept for a year'); end;
`

const journal = z.object({ entries: z.array(z.object({ when: z.number() })) })

/** How many migrations the file does not have yet. */
function missing(client: Database.Database, migrations: string): { count: number; first: boolean } {
  const { entries } = journal.parse(
    JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')),
  )
  const known = client
    .prepare("select 1 from sqlite_master where type = 'table' and name = '__drizzle_migrations'")
    .get()
  if (!known) return { count: entries.length, first: true }
  const last = z
    .object({ at: z.number().nullable() })
    .parse(client.prepare('select max(created_at) as at from __drizzle_migrations').get()).at
  if (last !== null && !entries.some(({ when }) => when === last)) {
    throw new MigrationError(
      'This database was used by a newer version. Start that version, or restore a backup from before the update.',
    )
  }
  return { count: entries.filter(({ when }) => when > (last ?? 0)).length, first: last === null }
}

/** Opens the database and brings it up to date. Copies it first if there is something to lose. */
export async function openDatabase({
  file,
  migrations,
  backupDir,
  now = () => new Date(),
}: {
  file: string
  migrations: string
  /** Without one there is no copy: the file is one itself. */
  backupDir?: string
  now?: () => Date
}): Promise<Db> {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const client = new Database(file)
  // SQLite gives the files beside it the same rights.
  chmodSync(file, 0o600)
  let copy: string | undefined
  try {
    client.pragma('journal_mode = WAL')
    client.pragma('synchronous = NORMAL')
    client.pragma('busy_timeout = 5000')
    // Off during migrations: SQLite changes a table by building it anew, which would delete
    // everything that refers to it.
    client.pragma('foreign_keys = OFF')
    const db = drizzle(client, { schema, casing: 'snake_case' })
    const { count, first } = missing(client, migrations)
    if (count > 0) {
      if (!first && backupDir !== undefined) {
        mkdirSync(backupDir, { recursive: true, mode: 0o700 })
        const time = now().toISOString().replaceAll(':', '-').replace(/\..*/, '')
        copy = join(backupDir, `before-update-${time}.db`)
        await client.backup(copy)
        chmodSync(copy, 0o600)
      }
      migrate(db, { migrationsFolder: migrations })
      const broken = client.pragma('foreign_key_check') as unknown[]
      if (broken.length > 0) throw new Error(`${String(broken.length)} rows refer to nothing`)
    }
    client.exec(guards)
    client.pragma('foreign_keys = ON')
    return db
  } catch (error) {
    client.close()
    if (error instanceof MigrationError) throw error
    throw new MigrationError(
      copy
        ? `The database could not be updated. Nothing is lost, a copy from before is in ${copy}.`
        : `The database ${file} could not be opened or set up.`,
      { cause: error },
    )
  }
}

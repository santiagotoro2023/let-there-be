import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MigrationError, openDatabase } from './open.ts'
import { recoveryCodes, settings } from './schema.ts'

const real = join(import.meta.dirname, '../../migrations')
let dir: string
let migrations: string
let file: string
let backupDir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  migrations = join(dir, 'migrations')
  cpSync(real, migrations, { recursive: true })
  file = join(dir, 'data/let-there-be.db')
  backupDir = join(dir, 'backup')
})
afterEach(() => {
  rmSync(dir, { recursive: true })
})

const open = () => openDatabase({ file, migrations, backupDir })

/** Adds a migration after the real ones, like the next version would. */
function addMigration(sql: string) {
  const path = join(migrations, 'meta/_journal.json')
  const journal = JSON.parse(readFileSync(path, 'utf8')) as {
    entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[]
  }
  const last = journal.entries.at(-1)
  if (!last) throw new Error('no migrations')
  journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1000, tag: '9999_next' })
  writeFileSync(path, JSON.stringify(journal))
  writeFileSync(join(migrations, '9999_next.sql'), sql)
}

const kept = { key: 'kept', value: { answer: 42 } }

describe('the database', () => {
  it('is set up on the first start, without a copy of nothing', async () => {
    const db = await open()
    db.insert(settings).values(kept).run()
    expect(db.select().from(settings).all()).toEqual([kept])
    expect(db.$client.pragma('journal_mode', { simple: true })).toBe('wal')
    db.$client.close()
    expect(readdirSync(dir)).not.toContain('backup')
  })

  it('refuses rows that refer to nothing', async () => {
    const db = await open()
    const nobody = { id: 'r1', userId: 'nobody', codeHash: 'x' }
    expect(() => db.insert(recoveryCodes).values(nobody).run()).toThrow(/FOREIGN KEY/)
    db.$client.close()
  })

  it('is copied before an update, with everything in it', async () => {
    const before = await open()
    before.insert(settings).values(kept).run()
    before.$client.close()

    addMigration('CREATE TABLE `later` (`id` text PRIMARY KEY NOT NULL);')
    const after = await open()
    expect(after.select().from(settings).all()).toHaveLength(1)
    after.$client.close()

    const [copy, ...others] = readdirSync(backupDir)
    expect(others).toEqual([])
    for (const path of [file, join(backupDir, copy ?? '')]) {
      expect(statSync(path).mode & 0o077).toBe(0)
    }
    const saved = new Database(join(backupDir, copy ?? ''), { readonly: true })
    expect(saved.prepare('select key from settings').all()).toEqual([{ key: 'kept' }])
    expect(saved.prepare("select 1 from sqlite_master where name = 'later'").get()).toBeUndefined()
    saved.close()
  })

  it('is not copied when there is nothing to update', async () => {
    ;(await open()).$client.close()
    ;(await open()).$client.close()
    expect(readdirSync(dir)).not.toContain('backup')
  })

  it('stays as it was when an update fails, and says where the copy is', async () => {
    const before = await open()
    before.insert(settings).values(kept).run()
    before.$client.close()

    addMigration('DELETE FROM `settings`;\n--> statement-breakpoint\nDROP TABLE `never_there`;')
    await expect(open()).rejects.toThrow(/could not be updated.*before-update-/)

    const after = new Database(file, { readonly: true })
    expect(after.prepare('select key from settings').all()).toEqual([{ key: 'kept' }])
    after.close()
  })

  it('refuses the file of a newer version', async () => {
    addMigration('CREATE TABLE `later` (`id` text PRIMARY KEY NOT NULL);')
    ;(await open()).$client.close()
    migrations = real
    const problem = await open().catch((error: unknown) => error)
    expect(problem).toBeInstanceOf(MigrationError)
    expect(String(problem)).toMatch(/newer version/)
  })
})

import { createHash, randomBytes } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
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
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Config } from '../config.ts'
import { openDatabase, type Db } from '../db/open.ts'
import * as schema from '../db/schema.ts'
import { createLog } from '../log.ts'
import { backUp, restore, showBackups, start } from '../start.ts'
import {
  addAdmin,
  addConnection,
  addPerson,
  setUpOwner,
  startTestServer,
  type TestServer,
} from '../testing/server.ts'
import {
  backupTask,
  checkBackup,
  hasFreshBackup,
  listBackups,
  makeBackup,
  tidyBackups,
  toKeep,
  watchBackups,
} from './backup.ts'
import { openCredentials, saveCredentials } from './credentials.ts'
import { openKeys } from './keys.ts'
import { finishRestore, prepareRestore } from './restore.ts'

const secret = 'a-password-that-nobody-may-read'
const quiet = createLog({ write: () => undefined })

/** Every byte of every file below it. */
const bytesIn = (folder: string): Buffer =>
  Buffer.concat(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((one) => one.isFile())
      .map((one) => readFileSync(join(one.parentPath, one.name))),
  )

describe('SECURITY 14: a backup', () => {
  let server: TestServer
  beforeEach(async () => {
    server = await startTestServer()
  })
  afterEach(() => server.close())
  const folder = (id = '') => join(server.core.backupDir, id)
  const finished = async (id: string) => {
    await expect
      .poll(() => server.core.db.select().from(schema.tasks).where(eq(schema.tasks.id, id)).get())
      .toMatchObject({ state: 'done' })
  }

  it('is complete, for nobody else to read, and holds no readable credential', async () => {
    const { core } = server
    addConnection(server, { id: 'c1' })
    saveCredentials(core, { connectionId: 'c1', userId: null }, { password: secret })
    mkdirSync(core.uploadsDir, { recursive: true })
    writeFileSync(join(core.uploadsDir, 'one.webp'), 'a picture')
    const kept = { kind: 'icon' as const, size: 9, createdAt: core.now().toISOString() }
    core.db
      .insert(schema.uploads)
      .values([
        { ...kept, id: 'one', userId: null },
        { ...kept, id: 'gone', userId: null },
      ])
      .run()
    const id = await makeBackup(core, 'manual')
    await checkBackup(core, id)
    // What was written lately stands in a file beside the database, so both are looked at.
    for (const place of [folder(id), join(core.uploadsDir, '..')]) {
      const bytes = bytesIn(place)
      expect(bytes.includes('c1')).toBe(true)
      expect(bytes.includes(secret)).toBe(false)
    }
    expect(readdirSync(folder(id)).sort()).toEqual(['backup.json', 'let-there-be.db', 'uploads'])
    expect(readdirSync(folder(`${id}/uploads`))).toEqual(['one.webp'])
    for (const name of ['', 'uploads', 'backup.json', 'let-there-be.db', 'uploads/one.webp']) {
      expect(statSync(join(folder(id), name)).mode & 0o077).toBe(0)
    }
    expect(await listBackups(core.backupDir)).toMatchObject([
      { id, reason: 'manual', createdAt: '2026-12-29T10:00:00.000Z' },
    ])
  })

  it.each([
    [
      'one byte is different',
      (file: string) => {
        writeFileSync(file, readFileSync(file).fill(7, 5000, 5001))
      },
    ],
    [
      'a part is missing',
      (file: string) => {
        writeFileSync(file, readFileSync(file).subarray(0, 9000))
      },
    ],
    [
      'the file is gone',
      (file: string) => {
        rmSync(file)
      },
    ],
  ])('is found to be damaged when %s', async (_, damage) => {
    const id = await makeBackup(server.core, 'manual')
    damage(folder(`${id}/let-there-be.db`))
    await expect(checkBackup(server.core, id)).rejects.toThrow('damaged')
  })

  it('leaves nothing behind that looks like one when it fails', async () => {
    const { core } = server
    writeFileSync(join(core.uploadsDir, '..', 'no-folder'), '')
    const broken = { ...core, backupDir: join(core.uploadsDir, '..', 'no-folder') }
    await expect(makeBackup(broken, 'manual')).rejects.toThrow()
    expect(await listBackups(broken.backupDir)).toEqual([])
    mkdirSync(folder('.partial-2026-12-28T09-00-00-000Z'), { recursive: true })
    mkdirSync(folder('.partial-2026-12-29T09-00-00-000Z'), { recursive: true })
    await tidyBackups(core)
    // The other one may be in the making.
    expect(readdirSync(folder())).toEqual(['.partial-2026-12-29T09-00-00-000Z'])
  })

  it('is made as a task, does not contain itself, and calls off the alarm', async () => {
    const { core } = server
    await addPerson(server)
    const watch = () => watchBackups.run(core, new AbortController().signal)
    const alarms = () =>
      core.db
        .select()
        .from(schema.alerts)
        .all()
        .filter(({ endedAt }) => endedAt === null)
    await watch()
    expect(alarms()).toEqual([])
    server.wait({ hours: 27 })
    await watch()
    expect(alarms()).toMatchObject([{ kind: 'backup_old' }])
    expect(await hasFreshBackup(core)).toBe(false)

    await finished(server.tasks.begin(backupTask, { reason: 'daily' }, null))
    expect(await hasFreshBackup(core)).toBe(true)
    expect(alarms()).toEqual([])
    const [backup] = await listBackups(core.backupDir)
    const copy = await openDatabase({
      file: folder(`${backup?.id ?? ''}/let-there-be.db`),
      migrations: join(import.meta.dirname, '../../migrations'),
    })
    expect(copy.select().from(schema.tasks).all()).toEqual([])
    copy.$client.close()
  })

  it('is there once a day for two weeks, once a week for eight, and never the last one less', () => {
    const now = new Date('2026-12-29T03:00:00.000Z')
    const all = Array.from({ length: 200 }, (_, index) => {
      const createdAt = new Date(now.getTime() - index * 12 * 60 * 60_000).toISOString()
      return { id: String(index), createdAt }
    })
    const kept = [...toKeep(all, now)].map(Number)
    // The two weeks touch three calendar weeks, so five more make eight.
    expect(kept.length).toBe(14 + 5)
    expect(Math.max(...kept)).toBeGreaterThan(6 * 14)
    expect(Math.max(...kept)).toBeLessThanOrEqual(8 * 14)
    const old = [{ id: 'old', createdAt: '2020-01-01T00:00:00.000Z' }]
    expect([...toKeep(old, now)]).toEqual(['old'])
  })

  it('is shown to admins, made by them, and deleted only with its name typed', async () => {
    const { browser } = await setUpOwner(server)
    const { body } = await browser.post('/api/backups')
    await finished((body as { task: string }).task)
    const shown = async () =>
      (await browser.get('/api/backups')).body as { backups: { id: string; name: string }[] }
    const { backups } = await shown()
    const { id = '', name = '' } = backups[0] ?? {}
    expect(name).toMatch(/^2026-12-29 \d\d:\d\d$/)
    const remove = (typed: string) =>
      browser.confirmed(
        { action: 'backup.remove', object: id, typed },
        'DELETE',
        `/api/backups/${id}`,
      )
    expect((await remove('2026-12-28 11:00')).status).toBe(400)
    expect((await browser.delete(`/api/backups/${id}`)).status).toBe(403)
    expect((await remove(name)).status).toBe(200)
    expect((await shown()).backups).toEqual([])
    for (const strange of ['..', '%2e%2e%2fuploads', '2026-12-29']) {
      const url = `/api/backups/${strange}`
      const asked = { action: 'backup.remove', object: strange, typed: '' }
      expect((await browser.confirmed(asked, 'DELETE', url)).status).toBe(404)
    }
  })

  it('is restored only by an owner', async () => {
    const owner = await setUpOwner(server)
    const { browser: admin } = await addAdmin(server)
    const id = await makeBackup(server.core, 'manual')
    const [backup] = await listBackups(server.core.backupDir)
    const asked = { action: 'backup.restore', object: id, typed: backup?.name ?? '' }
    const url = `/api/backups/${id}/restore`
    expect((await admin.confirmed(asked, 'POST', url)).status).toBe(403)
    expect((await owner.browser.post(url)).status).toBe(403)
    expect(server.restored).toEqual([])
    server.wait({ minutes: 1 })
    expect((await owner.browser.confirmed(asked, 'POST', url)).status).toBe(200)
    expect(server.restored).toMatchObject([{ id, from: 'home' }])
    // What is there now is kept too.
    expect((await listBackups(server.core.backupDir)).map(({ reason }) => reason)).toEqual([
      'restore',
      'manual',
    ])
  })
})

describe('SECURITY 14: a restore', () => {
  let dir: string
  let config: Config
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
    config = {
      origin: new URL('http://localhost'),
      trustedProxies: [],
      masterKeys: [randomBytes(32)],
      masterKeyFile: join(dir, 'master.key'),
      backupDir: join(dir, 'backup'),
      dataDir: join(dir, 'data'),
    }
  })
  afterEach(() => {
    rmSync(dir, { recursive: true })
  })
  const holder = { connectionId: 'c1', userId: null }
  const coreOf = (db: Db) => ({
    ...{ db, vault: openKeys(db, config.masterKeys).vault, log: quiet, origin: config.origin },
    ...{ uploadsDir: join(config.dataDir, 'uploads'), backupDir: config.backupDir },
    ...{ now: () => new Date(), allowLocal: false },
  })
  const change = async <Result>(
    work: (core: ReturnType<typeof coreOf>) => Result,
    at = config,
  ): Promise<Result> => {
    const db = await openDatabase({
      file: join(at.dataDir, 'let-there-be.db'),
      migrations: join(import.meta.dirname, '../../migrations'),
      backupDir: at.backupDir,
    })
    try {
      return work(coreOf(db))
    } finally {
      db.$client.close()
    }
  }
  /** Marco, his app with its password, a picture, a session and a task that is half done. */
  const live = () =>
    change((core) => {
      const { db } = core
      const createdAt = new Date().toISOString()
      db.insert(schema.roles)
        .values({ id: 'owner', name: null, base: 'owner', factorDemanded: true })
        .run()
      db.insert(schema.users)
        .values({ id: 'marco', name: 'marco', displayName: 'Marco', roleId: 'owner', createdAt })
        .run()
      addConnection({ core }, { id: 'c1' })
      saveCredentials(core, holder, { password: secret })
      mkdirSync(core.uploadsDir, { recursive: true })
      writeFileSync(join(core.uploadsDir, 'one.webp'), 'a picture')
      db.insert(schema.uploads)
        .values({ id: 'one', userId: 'marco', kind: 'icon', size: 9, createdAt })
        .run()
      db.insert(schema.sessions)
        .values({
          ...{ id: 's', tokenHash: 'x', userId: 'marco', stage: 'full', method: 'password' },
          ...{ createdAt, lastUsedAt: createdAt, provenAt: createdAt },
          ...{ device: '', address: '', zone: 'home' },
        })
        .run()
      db.insert(schema.tasks)
        .values({ id: 't', kind: 'k', input: {}, thing: '', state: 'running', createdAt })
        .run()
    })

  it('works on an empty machine, with nothing but the backup and the key', async () => {
    await live()
    const id = await backUp(config, quiet, 'manual')
    expect(await showBackups(config)).toContain(id)
    const empty = { ...config, dataDir: join(dir, 'new/data'), backupDir: join(dir, 'new/backup') }
    cpSync(join(config.backupDir, id), join(empty.backupDir, id), { recursive: true })

    expect(await restore(empty, quiet, 'latest')).toContain('Everybody has to sign in again.')
    await change((core) => {
      expect(openCredentials(core, holder)).toEqual({ password: secret })
      expect(core.db.select().from(schema.sessions).all()).toEqual([])
      // Nobody goes on with what was half done on that day.
      expect(core.db.select().from(schema.tasks).all()).toMatchObject([{ state: 'failed' }])
      expect(core.db.select().from(schema.activity).all()).toMatchObject([
        { kind: 'backup.restored', from: 'console' },
      ])
    }, empty)
    expect(readFileSync(join(empty.dataDir, 'uploads/one.webp'), 'utf8')).toBe('a picture')
    const running = await start(empty, quiet, { port: 0, host: '127.0.0.1', secure: false })
    expect((await fetch(`${running.address}/healthz`)).status).toBe(200)
    await running.stop()
  })

  it('puts everything back, keeps what was there, and refuses while the app runs', async () => {
    await live()
    const id = await backUp(config, quiet, 'manual')
    await change(({ db }) => db.update(schema.users).set({ displayName: 'Somebody else' }).run())
    const running = await start(config, quiet, { port: 0, host: '127.0.0.1', secure: false })
    await expect(restore(config, quiet, id)).rejects.toThrow('still running')
    await running.stop()
    const nameNow = () => change(({ db }) => db.select().from(schema.users).get()?.displayName)
    expect(await nameNow()).toBe('Somebody else')
    await restore(config, quiet, id)
    expect(await nameNow()).toBe('Marco')
    // And back again, because it was the wrong one.
    await restore(config, quiet, 'latest')
    expect(await nameNow()).toBe('Somebody else')
  })

  it('also helps when the present database is broken', async () => {
    await live()
    const id = await backUp(config, quiet, 'manual')
    writeFileSync(join(config.dataDir, 'let-there-be.db'), 'this is no database at all'.repeat(99))
    expect(await restore(config, quiet, id)).toContain('broken-')
    expect(await change(({ db }) => db.select().from(schema.users).all().length)).toBe(1)
  })

  it('changes nothing with a wrong key, a damaged file, or a name that does not exist', async () => {
    await live()
    const id = await backUp(config, quiet, 'manual')
    await change(({ db }) => db.update(schema.users).set({ displayName: 'Now' }).run())
    const before = () => change(({ db }) => db.select().from(schema.users).get()?.displayName)
    const empty = { ...config, dataDir: join(dir, 'new') }
    const other = { ...empty, masterKeys: [randomBytes(32)] }
    await expect(restore(other, quiet, id)).rejects.toThrow('not the one this backup was made with')
    expect(existsSync(join(empty.dataDir, 'let-there-be.db'))).toBe(false)
    writeFileSync(join(config.backupDir, id, 'uploads/one.webp'), 'another picture')
    await expect(restore(config, quiet, id)).rejects.toThrow('damaged')
    await expect(restore(config, quiet, `../${id}`)).rejects.toThrow('There is no backup')
    expect(await before()).toBe('Now')
  })

  it('refuses a backup from a newer version, and says from which', async () => {
    await live()
    await change(({ db }) =>
      db.$client
        .prepare("insert into __drizzle_migrations (hash, created_at) values ('x', 99999999999999)")
        .run(),
    ).catch(() => undefined)
    // Made by that newer version itself.
    const id = '2027-01-01T00-00-00-000Z'
    const folder = join(config.backupDir, id)
    mkdirSync(folder, { recursive: true })
    const client = new Database(join(config.dataDir, 'let-there-be.db'))
    await client.backup(join(folder, 'let-there-be.db'))
    client.close()
    const bytes = readFileSync(join(folder, 'let-there-be.db'))
    writeFileSync(
      join(folder, 'backup.json'),
      JSON.stringify({
        ...{ format: 1, version: '9.9.9', createdAt: '2027-01-01T00:00:00.000Z', reason: 'manual' },
        files: [
          {
            ...{ name: 'let-there-be.db', size: bytes.length },
            sha256: createHash('sha256').update(bytes).digest('hex'),
          },
        ],
      }),
    )
    const empty = { ...config, dataDir: join(dir, 'new') }
    await expect(restore(empty, quiet, id)).rejects.toThrow('from version 9.9.9')
  })

  it('goes on at the next start when it was interrupted while exchanging the files', async () => {
    await live()
    const id = await backUp(config, quiet, 'manual')
    const rename = () => change(({ db }) => db.update(schema.users).set({ displayName: 'x' }).run())
    const wish = { id, userId: 'marco', from: 'home' as const }
    // Only half prepared: nothing happens.
    await rename()
    mkdirSync(join(config.dataDir, 'restoring'))
    expect(await finishRestore(config)).toBe(false)
    // The pictures are exchanged already, the database is not.
    await prepareRestore(config, quiet, wish)
    rmSync(join(config.dataDir, 'uploads'), { recursive: true })
    cpSync(join(config.dataDir, 'restoring/uploads'), join(config.dataDir, 'uploads'), {
      recursive: true,
    })
    rmSync(join(config.dataDir, 'restoring/uploads'), { recursive: true })
    expect(await finishRestore(config)).toBe(true)
    expect(existsSync(join(config.dataDir, 'restoring'))).toBe(false)
    expect(readFileSync(join(config.dataDir, 'uploads/one.webp'), 'utf8')).toBe('a picture')
    await change(({ db }) => {
      expect(db.select().from(schema.users).get()?.displayName).toBe('Marco')
      expect(db.select().from(schema.activity).all()).toMatchObject([
        { kind: 'backup.restored', userId: 'marco' },
      ])
    })
  })
})

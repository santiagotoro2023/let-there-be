import { randomBytes, randomUUIDv7 } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addMasterKey, readMasterKeys, type Config } from '../config.ts'
import { openDatabase, type Db } from '../db/open.ts'
import * as schema from '../db/schema.ts'
import { createLog } from '../log.ts'
import { newKey, start } from '../start.ts'
import type { Core } from './core.ts'
import {
  describeCredentials,
  openCredentials,
  removeCredentials,
  saveCredentials,
} from './credentials.ts'
import { changeKey, openKeys, sealedColumns } from './keys.ts'
import { makeRecoveryCodes, startApp, useRecoveryCode } from './factors.ts'
import { places } from './vault.ts'

const quiet = createLog({ write: () => undefined })
const secret = 'a-password-of-a-service'
let dir: string
let config: Config
let db: Db
const oldKey = randomBytes(32)

const open = () =>
  openDatabase({
    file: join(dir, 'let-there-be.db'),
    migrations: join(import.meta.dirname, '../../migrations'),
    backupDir: join(dir, 'backup'),
  })
const coreOf = (keys: readonly Buffer[]): Core => ({
  ...{ db, vault: openKeys(db, keys).vault, log: quiet },
  ...{
    origin: new URL('https://home.example.com'),
    now: () => new Date(),
    uploadsDir: '',
    backupDir: '',
    allowLocal: false,
  },
})

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  const file = join(dir, 'master.key')
  writeFileSync(file, oldKey.toString('base64'), { mode: 0o600 })
  config = {
    origin: new URL('https://home.example.com'),
    trustedProxies: [],
    masterKeys: [oldKey],
    masterKeyFile: file,
    backupDir: join(dir, 'backup'),
    dataDir: dir,
  }
  db = await open()
  const createdAt = new Date().toISOString()
  db.insert(schema.connections)
    .values({
      ...{ id: 'c1', connector: 'paperless', name: 'Documents', accounts: 'shared', createdAt },
      ...{ address: 'https://documents.example.com', settings: {} },
    })
    .run()
  // Seeded by the server at its start, but no server runs here.
  db.insert(schema.roles)
    .values({ id: 'member', name: null, base: 'member', factorDemanded: false })
    .run()
  for (const name of ['anna', 'marco']) {
    db.insert(schema.users)
      .values({ id: name, name, displayName: name, roleId: 'member', createdAt })
      .run()
  }
})
afterEach(() => {
  db.$client.close()
  rmSync(dir, { recursive: true })
})

describe('SECURITY 6: credentials of services', () => {
  const shared = { connectionId: 'c1', userId: null }
  const annas = { connectionId: 'c1', userId: 'anna' }

  it('come back only for whom they belong to', () => {
    const core = coreOf([oldKey])
    saveCredentials(core, shared, { user: 'service', password: secret })
    saveCredentials(core, annas, { token: 'the-token-of-anna' })
    expect(openCredentials(core, shared)).toEqual({ user: 'service', password: secret })
    expect(openCredentials(core, annas)).toEqual({ token: 'the-token-of-anna' })
    expect(openCredentials(core, { connectionId: 'c1', userId: 'marco' })).toEqual({})
  })

  it('are replaced one by one, and never there twice', () => {
    const core = coreOf([oldKey])
    saveCredentials(core, shared, { user: 'service', password: 'an-older-password' })
    saveCredentials(core, shared, { password: secret })
    expect(openCredentials(core, shared)).toEqual({ user: 'service', password: secret })
    expect(describeCredentials(core, shared).map(({ field }) => field)).toEqual([
      'password',
      'user',
    ])
    const again = () =>
      db
        .insert(schema.credentials)
        .values({
          id: randomUUIDv7(),
          ...shared,
          field: 'user',
          sealed: Buffer.of(1),
          changedAt: '',
        })
        .run()
    expect(again).toThrow()
  })

  it('tell a page which fields are filled, never with what', () => {
    const core = coreOf([oldKey])
    saveCredentials(core, shared, { password: secret })
    expect(JSON.stringify(describeCredentials(core, shared))).not.toContain(secret)
  })

  it('go with the connection, with the person, or alone', () => {
    const core = coreOf([oldKey])
    const left = () => db.select().from(schema.credentials).all().length
    saveCredentials(core, shared, { password: secret })
    saveCredentials(core, annas, { password: secret })
    db.delete(schema.users).run()
    expect(left()).toBe(1)
    saveCredentials(core, shared, { user: 'service' })
    removeCredentials(core, shared)
    expect(left()).toBe(0)
    saveCredentials(core, shared, { password: secret })
    db.delete(schema.connections).run()
    expect(left()).toBe(0)
  })

  it('cannot be read in the bytes of the database', () => {
    saveCredentials(coreOf([oldKey]), shared, { password: secret })
    db.$client.pragma('wal_checkpoint(TRUNCATE)')
    const bytes = readFileSync(join(dir, 'let-there-be.db'))
    expect(bytes.includes('documents.example.com')).toBe(true)
    expect(bytes.includes(secret)).toBe(false)
    expect(bytes.includes(Buffer.from(secret).toString('base64'))).toBe(false)
  })
})

describe('SECURITY 6: a new master key', () => {
  /** One of everything that is sealed, and codes on paper. */
  const fill = (core: Core) => {
    saveCredentials(core, { connectionId: 'c1', userId: null }, { password: secret })
    saveCredentials(core, { connectionId: 'c1', userId: 'anna' }, { password: secret })
    const { key } = startApp(core, { id: 'anna', name: 'anna' })
    db.insert(schema.identityProviders)
      .values({
        ...{ id: 'p1', name: 'Elsewhere', issuer: 'https://auth.example.com', clientId: 'us' },
        clientSecret: core.vault.seal(secret, ...places.provider('p1')),
        ...{ secondFactor: false, roleByGroup: [] },
      })
      .run()
    return { key, codes: makeRecoveryCodes(core, 'anna') }
  }

  it('knows every sealed column of the database', () => {
    const blobs = Object.values<unknown>(schema)
      .filter((one) => one instanceof SQLiteTable)
      .flatMap((table) => {
        const { name, columns } = getTableConfig(table)
        return columns
          .filter((column) => column.columnType === 'SQLiteBlobBuffer')
          .map(
            (column) =>
              `${name}.${column.name.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)}`,
          )
      })
    // The public half of a passkey is no secret.
    expect(blobs.filter((name) => name !== 'passkeys.public_key').sort()).toEqual(
      [...sealedColumns].sort(),
    )
  })

  it('opens everything afterwards, and the old one nothing', async () => {
    const { key, codes } = fill(coreOf([oldKey]))
    db.$client.close()
    const printed = await newKey(config, quiet)
    const [next, ...more] = readMasterKeys(config.masterKeyFile)
    db = await open()
    if (!next) throw new Error('no key')
    expect(more).toEqual([])
    expect(next.equals(oldKey)).toBe(false)
    expect(printed).not.toContain(next.toString('base64'))

    const core = coreOf([next])
    expect(openCredentials(core, { connectionId: 'c1', userId: null })).toEqual({
      password: secret,
    })
    expect(openCredentials(core, { connectionId: 'c1', userId: 'anna' })).toEqual({
      password: secret,
    })
    const [app] = db.select().from(schema.totpSecrets).all()
    expect(core.vault.open(app?.secret ?? Buffer.of(), ...places.codeApp('anna'))).toBe(key)
    const [provider] = db.select().from(schema.identityProviders).all()
    expect(core.vault.open(provider?.clientSecret ?? Buffer.of(), ...places.provider('p1'))).toBe(
      secret,
    )
    // Codes on paper cannot be printed anew by a command. They go on working.
    expect(useRecoveryCode(core, 'anna', codes[0] ?? '')).toBe(true)
    expect(() => openKeys(db, [oldKey])).toThrow('does not belong to this database')
    expect(db.select().from(schema.activity).all()).toMatchObject([
      { kind: 'key.changed', from: 'console' },
    ])
  })

  it('finds the right one of two when it was interrupted, before or after', () => {
    fill(coreOf([oldKey]))
    const next = randomBytes(32)
    addMasterKey(config.masterKeyFile, next)
    const both = readMasterKeys(config.masterKeyFile)
    expect(both).toEqual([oldKey, next])
    const opened = openKeys(db, both)
    expect(opened.key).toEqual(oldKey)
    changeKey(db, opened, next)
    expect(openKeys(db, both).key).toEqual(next)
  })

  it('is refused while the server runs, and changes nothing', async () => {
    db.$client.close()
    const running = await start(config, quiet, { port: 0, host: '127.0.0.1', secure: false })
    await expect(newKey(config, quiet)).rejects.toThrow('still running')
    expect(readMasterKeys(config.masterKeyFile)).toEqual([oldKey])
    await running.stop()
    db = await open()
  }, 15_000)

  it('of somebody else does not start the server, and says why', async () => {
    coreOf([oldKey])
    db.$client.close()
    const other = { ...config, masterKeys: [randomBytes(32)] }
    await expect(start(other, quiet, { port: 0 })).rejects.toThrow('does not belong')
    db = await open()
  })
})

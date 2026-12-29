import { randomBytes } from 'node:crypto'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ConfigError, readConfig } from './config.ts'

let dir: string
let env: Record<string, string>
const key = randomBytes(32)

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  const file = join(dir, 'master.key')
  writeFileSync(file, `${key.toString('base64')}\n`, { mode: 0o600 })
  env = {
    PATH: '/usr/bin',
    LET_THERE_BE_ORIGIN: 'https://home.example.com',
    LET_THERE_BE_MASTER_KEY_FILE: file,
    LET_THERE_BE_BACKUP_DIR: join(dir, 'backup'),
  }
})
afterEach(() => {
  rmSync(dir, { recursive: true })
})

const problem = () => {
  try {
    readConfig(env)
  } catch (error) {
    if (error instanceof ConfigError) return error.message
    throw error
  }
  throw new Error('the configuration was accepted')
}

describe('configuration', () => {
  it('reads a complete one', () => {
    env.LET_THERE_BE_TRUSTED_PROXY = '10.0.0.2, 10.0.0.3'
    env.TZ = 'Europe/Zurich'
    const config = readConfig(env)
    expect(config.origin.hostname).toBe('home.example.com')
    expect(config.trustedProxies).toEqual(['10.0.0.2', '10.0.0.3'])
    expect(config.masterKey.equals(key)).toBe(true)
  })

  it('trusts no proxy unless told', () => {
    expect(readConfig(env).trustedProxies).toEqual([])
  })

  it('names a missing value', () => {
    delete env.LET_THERE_BE_ORIGIN
    expect(problem()).toBe('LET_THERE_BE_ORIGIN: missing')
  })

  it('names an unknown setting, because it may be a typing error', () => {
    env.LET_THERE_BE_TRUSTED_PROXIES = '10.0.0.2'
    expect(problem()).toBe('LET_THERE_BE_TRUSTED_PROXIES: unknown setting')
  })

  it.each(['http://home.example.com', 'https://home.example.com/app', 'home.example.com', ''])(
    'refuses "%s" as address',
    (value) => {
      env.LET_THERE_BE_ORIGIN = value
      expect(problem()).toMatch(/^LET_THERE_BE_ORIGIN: has to be an https address/)
    },
  )

  it.each(['nginx', '10.0.0.0/8', '10.0.0.2 10.0.0.3'])('refuses "%s" as proxy', (value) => {
    env.LET_THERE_BE_TRUSTED_PROXY = value
    expect(problem()).toMatch(/^LET_THERE_BE_TRUSTED_PROXY: /)
  })

  it('refuses a time zone that does not exist', () => {
    env.TZ = 'Europe/Zuerich'
    expect(problem()).toMatch(/^TZ: /)
  })
})

describe('SECURITY 6: the master key', () => {
  it.each([0o640, 0o604, 0o644])('is refused if others can read it (%o)', (mode) => {
    chmodSync(join(dir, 'master.key'), mode)
    expect(problem()).toMatch(/others can read/)
  })

  it('is refused if it is too short, without quoting it', () => {
    writeFileSync(join(dir, 'master.key'), 'c2hvcnQ=')
    expect(problem()).toMatch(/does not hold a key/)
    expect(problem()).not.toContain('c2hvcnQ=')
  })

  it('is refused if it does not exist', () => {
    env.LET_THERE_BE_MASTER_KEY_FILE = join(dir, 'nothing')
    expect(problem()).toMatch(/cannot be read/)
  })
})

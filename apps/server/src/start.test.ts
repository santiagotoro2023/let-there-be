import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { request } from 'node:https'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { openDatabase } from './db/open.ts'
import { users } from './db/schema.ts'
import { createLog } from './log.ts'
import { resetAccess, start } from './start.ts'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true })
})

/** Trusts only the certificate the server made. */
const status = (port: string) =>
  new Promise((resolve, reject) => {
    request(
      {
        host: '127.0.0.1',
        port,
        path: '/healthz',
        servername: 'home.example.com',
        ca: readFileSync(join(dir, 'tls/certificate.pem')),
      },
      (answer) => {
        answer.resume()
        resolve(answer.statusCode)
      },
    )
      .on('error', reject)
      .end()
  })

it('starts on an empty folder, answers over HTTPS, stops and starts again', async () => {
  const config = {
    origin: new URL('https://home.example.com'),
    trustedProxies: [],
    masterKeys: [randomBytes(32)],
    masterKeyFile: join(dir, 'master.key'),
    backupDir: join(dir, 'backup'),
    dataDir: dir,
  }
  const log = createLog({ write: () => undefined })
  for (let time = 0; time < 2; time++) {
    const running = await start(config, log, { port: 0 })
    expect(await status(new URL(running.address).port)).toBe(200)
    await running.stop()
    // Closed cleanly: SQLite has put everything into the one file.
    expect(existsSync(join(dir, 'let-there-be.db-wal'))).toBe(false)
  }
})

const signInRequest = (body: string, length = body.length) =>
  [
    'POST /api/session HTTP/1.1',
    'host: localhost',
    'origin: http://localhost',
    'x-requested-with: let-there-be',
    'content-type: application/json',
    `content-length: ${String(length)}`,
    // The server then says at once that it has the request.
    'expect: 100-continue',
    '',
    body,
  ].join('\r\n')

// Docker waits ten seconds before it kills.
it.each([
  // Whoever is being answered gets their answer. The browser would like to keep the connection.
  [
    'a request is still running',
    signInRequest('{"name":"a","password":"b"}'),
    /^HTTP\/1.1 401/m,
    2000,
  ],
  ['somebody never finishes theirs', signInRequest('{', 50), /^HTTP\/1.1 100 Continue\s+$/, 7000],
])(
  'stops soon while %s',
  async (_, sent, expected, limit) => {
    const config = {
      origin: new URL('http://localhost'),
      trustedProxies: [],
      masterKeys: [randomBytes(32)],
      masterKeyFile: join(dir, 'master.key'),
      backupDir: join(dir, 'backup'),
      dataDir: dir,
    }
    const log = createLog({ write: () => undefined })
    const running = await start(config, log, { port: 0, host: '127.0.0.1', secure: false })
    const socket = connect(Number(new URL(running.address).port), '127.0.0.1')
    let answer = ''
    socket.setEncoding('utf8').on('data', (text: string) => (answer += text))
    socket.on('error', () => undefined)
    const closed = once(socket, 'close')
    socket.write(sent)
    // The checking of a password takes much longer than this first answer.
    await once(socket, 'data')
    const before = Date.now()
    await running.stop()
    expect(Date.now() - before).toBeLessThan(limit)
    await closed
    expect(answer).toMatch(expected)
    expect(existsSync(join(dir, 'let-there-be.db-wal'))).toBe(false)
  },
  10_000,
)

it('gives somebody a new way in from the console, while the server runs', async () => {
  const lines: string[] = []
  const log = createLog({ write: (line) => void lines.push(line) }, 'debug')
  const config = {
    origin: new URL('https://home.example.com'),
    trustedProxies: [],
    masterKeys: [randomBytes(32)],
    masterKeyFile: join(dir, 'master.key'),
    backupDir: join(dir, 'backup'),
    dataDir: dir,
  }
  const running = await start(config, log, { port: 0 })
  await expect(resetAccess(config, log, 'Marco')).rejects.toThrow('There is no account yet.')
  const db = await openDatabase({
    file: join(dir, 'let-there-be.db'),
    migrations: join(import.meta.dirname, '../migrations'),
    backupDir: config.backupDir,
  })
  const createdAt = new Date().toISOString()
  const person = { displayName: 'Marco', roleId: 'owner', createdAt } as const
  db.insert(users)
    .values([
      { ...person, id: '1', name: 'marco' },
      { ...person, id: '2', name: 'anna', state: 'blocked' },
    ])
    .run()
  db.$client.close()

  const printed = await resetAccess(config, log, ' MARCO ')
  const token = /https:\/\/home\.example\.com\/invitation#(\S+)/.exec(printed)?.[1] ?? ''
  expect(token.length).toBeGreaterThan(30)
  expect(lines.join('')).not.toContain(token)
  await expect(resetAccess(config, log, 'Berta')).rejects.toThrow('There are: marco, anna')
  await expect(resetAccess(config, log, 'anna')).rejects.toThrow('anna is blocked')
  await running.stop()
})

it('does not start without configuration, and says in one line what is missing', async () => {
  const { code, output } = await new Promise<{ code: unknown; output: string }>((resolve) => {
    execFile(
      process.execPath,
      [join(import.meta.dirname, 'main.ts')],
      { env: {} },
      (error, stdout) => {
        resolve({ code: error?.code, output: stdout })
      },
    )
  })
  expect(code).toBe(1)
  expect(output.trim().split('\n')).toHaveLength(1)
  expect(output).toContain('LET_THERE_BE_ORIGIN: missing')
  expect(output).not.toContain('stack')
})

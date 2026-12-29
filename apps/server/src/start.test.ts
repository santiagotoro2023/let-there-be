import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { request } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createLog } from './log.ts'
import { start } from './start.ts'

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
    masterKey: randomBytes(32),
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

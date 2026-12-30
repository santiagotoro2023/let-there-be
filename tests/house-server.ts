import { randomBytes, randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer as createWeb } from 'node:http'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { readMasterKeys } from '../apps/server/src/config.ts'
import { createLog } from '../apps/server/src/log.ts'
import { serve, stopOnSignal } from '../apps/server/src/start.ts'

// The real server with a fresh folder and the built pages, for tests/house.ts. Prints its address.
const [dir, web, given] = process.argv.slice(2)
if (!dir || !web) throw new Error('Usage: node tests/house-server.ts <folder> <built pages>')

/**
 * Below those that the system hands out by itself. Between our look and our start, one of those can go
 * to any other program.
 */
async function freePort(): Promise<number> {
  for (;;) {
    const port = randomInt(20_000, 32_000)
    const isFree = await new Promise<boolean>((done) => {
      const probe = createServer()
        .once('error', () => {
          done(false)
        })
        .listen(port, '127.0.0.1', () => {
          probe.close(() => {
            done(true)
          })
        })
    })
    if (isFree) return port
  }
}

/** The same as before, after a restart. */
const port = given ? Number(given) : await freePort()
const keyFile = join(dir, 'master.key')
if (!existsSync(keyFile)) {
  writeFileSync(keyFile, randomBytes(32).toString('base64'), { mode: 0o600 })
}
const config = {
  // Browsers trust localhost without a certificate, so that passkeys can be tested too.
  origin: new URL(`http://localhost:${String(port)}`),
  trustedProxies: [],
  masterKeys: readMasterKeys(keyFile),
  masterKeyFile: keyFile,
  backupDir: join(dir, 'backup'),
  dataDir: dir,
}
const log = createLog(undefined, 'info')

// The machine around it, and the place where new versions appear. `machine` in house.ts plays both.
const update = {
  requestDir: join(dir, 'request'),
  updatesDir: join(dir, 'updates'),
  releases: await new Promise<URL>((done) => {
    const releases = createWeb((_request, answer) => {
      const file = join(dir, 'release.json')
      if (existsSync(file)) answer.end(readFileSync(file))
      else answer.writeHead(404).end('{}')
    }).listen(0, '127.0.0.1', () => {
      const address = releases.address()
      const own = typeof address === 'object' && address ? address.port : 0
      done(new URL(`http://127.0.0.1:${String(own)}/`))
    })
    // It ends with the server under test, not after it.
    releases.unref()
  }),
}
mkdirSync(update.requestDir, { recursive: true })
mkdirSync(update.updatesDir, { recursive: true })
stopOnSignal(await serve(config, log, { port, host: '127.0.0.1', secure: false, web, update }))

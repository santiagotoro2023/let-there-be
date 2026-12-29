import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { readMasterKeys } from '../apps/server/src/config.ts'
import { createLog } from '../apps/server/src/log.ts'
import { serve, stopOnSignal } from '../apps/server/src/start.ts'

// The real server with a fresh folder and the built pages, for tests/house.ts. Prints its address.
const [dir, web, given] = process.argv.slice(2)
if (!dir || !web) throw new Error('Usage: node tests/house-server.ts <folder> <built pages>')

/** The same as before, after a restart. */
const port = given
  ? Number(given)
  : await new Promise<number>((done) => {
      const probe = createServer().listen(0, '127.0.0.1', () => {
        const address = probe.address()
        probe.close(() => {
          done(typeof address === 'object' && address ? address.port : 0)
        })
      })
    })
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
stopOnSignal(await serve(config, log, { port, host: '127.0.0.1', secure: false, web }))

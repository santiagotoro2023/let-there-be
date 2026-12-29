import { randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { createLog } from '../apps/server/src/log.ts'
import { start, stopOnSignal } from '../apps/server/src/start.ts'

// The real server with a fresh folder and the built pages, for tests/house.ts. Prints its address.
const [dir, web] = process.argv.slice(2)
if (!dir || !web) throw new Error('Usage: node tests/house-server.ts <folder> <built pages>')

const port = await new Promise<number>((done) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const address = probe.address()
    probe.close(() => {
      done(typeof address === 'object' && address ? address.port : 0)
    })
  })
})
const config = {
  // Browsers trust localhost without a certificate, so that passkeys can be tested too.
  origin: new URL(`http://localhost:${String(port)}`),
  trustedProxies: [],
  masterKeys: [randomBytes(32)],
  // Never written: only `new-key` does that.
  masterKeyFile: join(dir, 'master.key'),
  backupDir: join(dir, 'backup'),
  dataDir: dir,
}
const log = createLog(undefined, 'info')
stopOnSignal(await start(config, log, { port, host: '127.0.0.1', secure: false, web }))

import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readMasterKeys } from './config.ts'
import { createLog } from './log.ts'
import { serve, stopOnSignal } from './start.ts'

// `pnpm dev`: plain HTTP behind Vite, with its own database and key in .dev/. Delete that folder
// to begin as on the first day. DEV_ORIGIN is for looking at it from another machine: links for
// invitations then lead there.
const dir = join(import.meta.dirname, '../../../.dev')
const key = join(dir, 'master.key')
mkdirSync(dir, { recursive: true, mode: 0o700 })
if (!existsSync(key)) writeFileSync(key, randomBytes(32).toString('base64'), { mode: 0o600 })

const config = {
  origin: new URL(process.env.DEV_ORIGIN ?? 'http://localhost:5173'),
  trustedProxies: [],
  masterKeys: readMasterKeys(key),
  masterKeyFile: key,
  backupDir: join(dir, 'backup'),
  dataDir: dir,
}
stopOnSignal(
  await serve(config, createLog(undefined, 'debug'), {
    port: 8787,
    // Only for Vite on this machine, which passes everything on.
    host: '127.0.0.1',
    secure: false,
  }),
)

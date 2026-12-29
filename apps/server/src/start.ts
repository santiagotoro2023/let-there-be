import { join } from 'node:path'
import type { Logger } from 'pino'
import type { Config } from './config.ts'
import { Vault } from './core/vault.ts'
import { openDatabase } from './db/open.ts'
import { createApp } from './http/app.ts'
import { certificateFor } from './http/certificate.ts'

export interface Running {
  /** Where it listens, with the port it got. */
  address: string
  /** Lets running requests finish, then closes the database cleanly. */
  stop: () => Promise<void>
}

interface StartOptions {
  port: number
  host?: string
  secure?: boolean
  /** The folder with the built pages. */
  web?: string
}

export async function start(
  config: Config,
  log: Logger,
  { port, host = '0.0.0.0', secure = true, web }: StartOptions,
): Promise<Running> {
  const db = await openDatabase({
    file: join(config.dataDir, 'let-there-be.db'),
    migrations: join(import.meta.dirname, '../migrations'),
    backupDir: config.backupDir,
  })
  try {
    const tls = join(config.dataDir, 'tls')
    const app = await createApp({
      core: {
        db,
        log,
        vault: new Vault(config.masterKey),
        origin: config.origin,
        now: () => new Date(),
      },
      trustedProxies: config.trustedProxies,
      strict: !secure,
      ...(secure && { certificate: await certificateFor(config.origin.hostname, tls) }),
      ...(web && { web }),
    })
    const address = await app.listen({ host, port })
    log.info({ address: config.origin.origin }, 'started')
    return {
      address,
      stop: async () => {
        await app.close()
        db.$client.close()
        log.info('stopped')
      },
    }
  } catch (error) {
    db.$client.close()
    throw error
  }
}

/** Ends cleanly when the container or the terminal asks for it. */
export function stopOnSignal(running: Running) {
  let stopping = false
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      if (!stopping) void running.stop()
      stopping = true
    })
  }
}

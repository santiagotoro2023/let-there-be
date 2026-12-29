import { join } from 'node:path'
import type { Logger } from 'pino'
import { ConfigError, type Config } from './config.ts'
import { signInName } from './core/accounts.ts'
import { record } from './core/activity.ts'
import type { Core } from './core/core.ts'
import { inviteBack } from './core/people.ts'
import { Vault } from './core/vault.ts'
import { openDatabase } from './db/open.ts'
import { users } from './db/schema.ts'
import { createApp } from './http/app.ts'
import { certificateFor } from './http/certificate.ts'

/** What is still running when the app has to stop gets this long. */
const graceMs = 5000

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

async function openCore(config: Config, log: Logger, allowLocal: boolean): Promise<Core> {
  const db = await openDatabase({
    file: join(config.dataDir, 'let-there-be.db'),
    migrations: join(import.meta.dirname, '../migrations'),
    backupDir: config.backupDir,
  })
  const { origin, masterKey } = config
  return { db, log, vault: new Vault(masterKey), origin, now: () => new Date(), allowLocal }
}

/**
 * `reset-access <name>` in the container, for whoever has lost every way in. Gives back what to
 * print. Safe while the server runs.
 */
export async function resetAccess(config: Config, log: Logger, name: string): Promise<string> {
  const core = await openCore(config, log, false)
  try {
    const all = core.db.select().from(users).all()
    const user = all.find((one) => one.name === signInName(name))
    if (!user) {
      const names = all.map((one) => one.name).join(', ')
      throw new ConfigError(
        names ? `Nobody signs in as "${name}". There are: ${names}` : 'There is no account yet.',
      )
    }
    if (user.state === 'blocked') {
      throw new ConfigError(`${user.name} is blocked. An owner can unblock them under Users.`)
    }
    const link = inviteBack(core, 'console', user.id)
    record(core, {
      userId: null,
      kind: 'person.way_back',
      thing: user.displayName,
      from: 'console',
    })
    return [
      `${user.name} can choose a new password here, once and within 72 hours:`,
      link,
      'The old password, second factors, links and sessions end when it is used.',
    ].join('\n')
  } finally {
    core.db.$client.close()
  }
}

export async function start(
  config: Config,
  log: Logger,
  { port, host = '0.0.0.0', secure = true, web }: StartOptions,
): Promise<Running> {
  const core = await openCore(config, log, !secure)
  const { db } = core
  try {
    const tls = join(config.dataDir, 'tls')
    const app = await createApp({
      core,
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
        // Browsers keep a connection after its answer, and Node would wait a minute for them. Docker
        // waits ten seconds, then kills, and the database would not be closed cleanly.
        const tidy = setInterval(() => {
          app.server.closeIdleConnections()
        }, 100)
        const enough = setTimeout(() => {
          app.server.closeAllConnections()
        }, graceMs)
        await app.close()
        clearInterval(tidy)
        clearTimeout(enough)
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

import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import type { Logger } from 'pino'
import { addMasterKey, ConfigError, keepMasterKey, type Config } from './config.ts'
import { signInName } from './core/accounts.ts'
import { record } from './core/activity.ts'
import type { Core } from './core/core.ts'
import { connectors } from './connectors/index.ts'
import { Apps } from './core/apps.ts'
import { changeKey, openKeys } from './core/keys.ts'
import { housekeeping } from './core/housekeeping.ts'
import { inviteBack } from './core/people.ts'
import { openDatabase } from './db/open.ts'
import { users } from './db/schema.ts'
import { Schedule } from './core/schedule.ts'
import { Tasks, type TaskKind } from './core/tasks.ts'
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

/** What this app does by plan, and what it can do step by step. */
const jobs = [housekeeping]
const taskKinds: readonly TaskKind<unknown>[] = []

interface StartOptions {
  port: number
  host?: string
  secure?: boolean
  /** The folder with the built pages. */
  web?: string
}

const openData = ({ dataDir, backupDir }: Config) =>
  openDatabase({
    file: join(dataDir, 'let-there-be.db'),
    migrations: join(import.meta.dirname, '../migrations'),
    backupDir,
  })

const placesOf = ({ origin, dataDir }: Config) => ({
  origin,
  uploadsDir: join(dataDir, 'uploads'),
})

async function openCore(config: Config, log: Logger, allowLocal: boolean): Promise<Core> {
  const db = await openData(config)
  try {
    const { vault } = openKeys(db, config.masterKeys)
    return { ...{ db, log, vault, allowLocal }, ...placesOf(config), now: () => new Date() }
  } catch (error) {
    db.$client.close()
    throw error
  }
}

/**
 * `new-key` in the container: a new master key, for whoever fears that somebody has seen the old
 * one. Gives back what to print. Only while the server is stopped, because a running one would go on
 * with the old key.
 */
export async function newKey(config: Config, log: Logger): Promise<string> {
  const { masterKeyFile: file } = config
  const db = await openData(config)
  try {
    try {
      // SQLite only allows this to whoever is alone with the file.
      db.$client.pragma('journal_mode = DELETE')
    } catch {
      throw new ConfigError('Let There Be is still running. Stop it first, then try again.')
    }
    const opened = openKeys(db, config.masterKeys)
    const next = randomBytes(32)
    try {
      // First what an earlier, interrupted change has left behind.
      keepMasterKey(file, opened.key)
      addMasterKey(file, next)
    } catch {
      throw new ConfigError(`${file} cannot be written. Mount it without "ro" for this command.`)
    }
    changeKey(db, opened, next)
    keepMasterKey(file, next)
    const { vault } = openKeys(db, [next])
    const core = { db, log, vault, ...placesOf(config), now: () => new Date(), allowLocal: false }
    record(core, { userId: null, kind: 'key.changed', from: 'console' })
    return [
      'There is a new master key, and everything is encrypted with it.',
      'Keep a copy of the key file outside of this machine, not beside the backups.',
      'Backups from before still need the old key.',
    ].join('\n')
  } finally {
    db.$client.close()
  }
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
  const tasks = new Tasks(core, taskKinds)
  const apps = new Apps(core, connectors)
  const schedule = new Schedule(core, [...jobs, apps.watch])
  try {
    const tls = join(config.dataDir, 'tls')
    const app = await createApp({
      core,
      ...{ tasks, apps },
      trustedProxies: config.trustedProxies,
      strict: !secure,
      ...(secure && { certificate: await certificateFor(config.origin.hostname, tls) }),
      ...(web && { web }),
    })
    const address = await app.listen({ host, port })
    tasks.start()
    schedule.start()
    log.info({ address: config.origin.origin }, 'started')
    return {
      address,
      stop: async () => {
        // Browsers keep a connection after its answer, and Node would wait a minute for them. Docker
        // waits ten seconds, then kills, and the database would not be closed cleanly.
        const tidy = setInterval(() => {
          app.server.closeIdleConnections()
        }, 100)
        const { promise: patience, resolve: loseIt } = Promise.withResolvers<undefined>()
        const enough = setTimeout(() => {
          app.server.closeAllConnections()
          loseIt(undefined)
        }, graceMs)
        // Work that does not listen to its signal is cut off. It begins again at the next start.
        const work = Promise.all([schedule.stop(), tasks.stop(), apps.stop()])
        await Promise.all([app.close(), Promise.race([work, patience])])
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

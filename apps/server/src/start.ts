import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { hostReport, machineId, type BackupReason } from '@let-there-be/shared'
import Database from 'better-sqlite3'
import type { Logger } from 'pino'
import { z } from 'zod'
import { addMasterKey, ConfigError, keepMasterKey, type Config } from './config.ts'
import { signInName } from './core/accounts.ts'
import { record } from './core/activity.ts'
import type { Core } from './core/core.ts'
import { connectors } from './connectors/index.ts'
import { Actions, longAction } from './core/actions.ts'
import { Apps } from './core/apps.ts'
import { Helper } from './core/helper.ts'
import { Hosts } from './core/hosts.ts'
import { placeAgent } from './core/placing.ts'
import { renewAgent, renewing } from './core/renewing.ts'
import { Chats } from './core/chats.ts'
import { Consoles } from './core/consoles.ts'
import { changeKey, openKeys } from './core/keys.ts'
import {
  backupTask,
  checkBackup,
  databaseName,
  listBackups,
  makeBackup,
  nightlyBackup,
  watchBackups,
} from './core/backup.ts'
import { finishRestore, prepareRestore } from './core/restore.ts'
import { housekeeping } from './core/housekeeping.ts'
import { inviteBack } from './core/people.ts'
import { openDatabase } from './db/open.ts'
import { users } from './db/schema.ts'
import { Schedule } from './core/schedule.ts'
import { Tasks, type TaskKind } from './core/tasks.ts'
import { Updates, type UpdatePlaces } from './core/updates.ts'
import { Problem } from './problem.ts'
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
const jobs = [housekeeping, watchBackups]
const taskKinds: readonly TaskKind<unknown>[] = [backupTask]

interface StartOptions {
  port: number
  host?: string
  secure?: boolean
  /** The folder with the built pages. */
  web?: string
  update?: UpdatePlaces
}

const openData = ({ dataDir, backupDir }: Config) =>
  openDatabase({
    file: join(dataDir, databaseName),
    migrations: join(import.meta.dirname, '../migrations'),
    backupDir,
  })

const placesOf = ({ origin, dataDir, backupDir }: Config) => ({
  ...{ origin, backupDir },
  uploadsDir: join(dataDir, 'uploads'),
})

/**
 * `backup` in the container, also while the server runs. `deploy/update.sh` uses it, so the last
 * line is the ID alone.
 */
export async function backUp(config: Config, log: Logger, reason: BackupReason): Promise<string> {
  const core = await openCore(config, log, false)
  try {
    const id = await makeBackup(core, reason)
    await checkBackup(core, id)
    return id
  } finally {
    core.db.$client.close()
  }
}

/** `backups` in the container: what there is, the newest first. */
export async function showBackups({ backupDir }: Config): Promise<string> {
  const all = await listBackups(backupDir)
  if (all.length === 0) return `There is no backup in ${backupDir} yet.`
  const megabytes = (size: number) => `${(size / 1e6).toFixed(1)} MB`
  return all
    .map(({ id, version, reason, size }) => [id, version, reason, megabytes(size)].join('  '))
    .join('\n')
}

const refusals: Partial<Record<string, string>> = {
  damaged: 'This backup is damaged. Take another one.',
  key: 'The master key in the file is not the one this backup was made with. Put that one back.',
}

/**
 * `restore <ID or "latest">` in the container, also on a machine that has nothing yet. Only while
 * the server is stopped: a running one would go on writing into the old file.
 */
export async function restore(config: Config, log: Logger, wanted: string): Promise<string> {
  const { dataDir, backupDir } = config
  const all = await listBackups(backupDir)
  const backup = wanted === 'latest' ? all[0] : all.find(({ id }) => id === wanted)
  if (!backup) {
    throw new ConfigError(
      `There is no backup "${wanted}" in ${backupDir}. The command "backups" lists them.`,
    )
  }
  const file = join(dataDir, databaseName)
  let aside: string | undefined
  if (existsSync(file)) {
    if (!isAlone(file)) {
      throw new ConfigError('Let There Be is still running. Stop it first, then try again.')
    }
    try {
      aside = await backUp(config, log, 'restore')
    } catch (error) {
      // What brings somebody here may be exactly that the database is broken.
      log.warn({ err: error }, 'the present data could not be backed up')
      aside = `broken-${String(Date.now())}`
      mkdirSync(join(backupDir, aside), { recursive: true, mode: 0o700 })
      for (const end of ['', '-wal', '-shm']) {
        if (existsSync(file + end))
          copyFileSync(file + end, join(backupDir, aside, databaseName + end))
      }
    }
  }
  try {
    await prepareRestore(config, log, { id: backup.id, userId: null, from: 'console' })
  } catch (error) {
    const { code, detail = '' } = error instanceof Problem ? error.body : { code: undefined }
    if (code === 'unsupported_version') {
      throw new ConfigError(`This backup is from version ${backup.version}. Start that one.`)
    }
    const known = refusals[detail]
    if (known) throw new ConfigError(known)
    throw error
  }
  await finishRestore(config)
  return [
    `Everything is as it was at ${backup.name}. Everybody has to sign in again.`,
    ...(aside ? [`What was here until now is in ${join(backupDir, aside)}.`] : []),
  ].join('\n')
}

/** Whether nobody else has the database open. SQLite only lets go of its mode for one alone. */
function isAlone(file: string): boolean {
  const client = new Database(file)
  try {
    client.pragma('journal_mode = DELETE')
    return true
  } catch (error) {
    // Broken is not the same as busy.
    return !(error instanceof Database.SqliteError && error.code.startsWith('SQLITE_BUSY'))
  } finally {
    client.close()
  }
}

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

const hostAtConsole = z.strictObject({ ...hostReport.shape, own: machineId.nullable() })

/**
 * `add-host` in the container: connects the Proxmox host that this app was just installed on.
 *
 * @param given What `deploy/add-proxmox-host.sh` has written, and which machine is this one.
 */
export async function addHost(
  config: Config,
  log: Logger,
  given: string,
  { port = 8006, allowLocal = false } = {},
): Promise<string> {
  let parsed
  try {
    parsed = hostAtConsole.safeParse(JSON.parse(given))
  } catch {
    // Not what is wrong with it: a key could stand there.
    throw new ConfigError('This is not what a host says. Use the line that the app shows.')
  }
  if (!parsed.success) throw new ConfigError('Something is missing in what the host says.')
  const { own, ...report } = parsed.data
  const core = await openCore(config, log, allowLocal)
  try {
    await new Hosts(core, new Apps(core, connectors), port).joinAtConsole(report, own)
    return `${report.node} is connected.`
  } catch (error) {
    if (!(error instanceof Problem)) throw error
    const { code, detail } = error.body
    throw new ConfigError(`The host does not answer as it should: ${[code, detail].join(' ')}`)
  } finally {
    core.db.$client.close()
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

/**
 * Starts, and starts again when a backup is restored. In the same process, so that it works
 * wherever this runs and does not depend on Docker to notice.
 */
export async function serve(config: Config, log: Logger, options: StartOptions): Promise<Running> {
  let isOver = false
  let turn: Promise<Running>
  const restart = () => {
    turn = turn.then(async (now) => {
      if (isOver) return now
      await now.stop()
      const port = Number(new URL(now.address).port)
      return start(config, log, { ...options, port }, restart)
    })
    turn.catch((error: unknown) => {
      log.fatal({ err: error }, 'could not start again')
      process.exitCode = 1
    })
  }
  turn = start(config, log, options, restart)
  const { address } = await turn
  return {
    address,
    stop: async () => {
      isOver = true
      await (await turn).stop()
    },
  }
}

export async function start(
  config: Config,
  log: Logger,
  { port, host = '0.0.0.0', secure = true, web, update }: StartOptions,
  restart: () => void = () => undefined,
): Promise<Running> {
  if (await finishRestore(config)) log.info('a backup was restored')
  const core = await openCore(config, log, !secure)
  const { db } = core
  const apps = new Apps(core, connectors)
  const long = longAction(apps)
  const hosts = new Hosts(core, apps)
  const placing = placeAgent(apps, hosts)
  const renewal = renewAgent(apps, hosts)
  const tasks = new Tasks(core, [...taskKinds, long, placing, renewal])
  const actions = new Actions(core, apps, tasks, long)
  const helper = new Helper(core, apps, actions)
  const chats = new Chats(core, apps, helper)
  const consoles = new Consoles(core, apps)
  const updates = new Updates(core, update)
  const schedule = new Schedule(core, [
    ...[...jobs, nightlyBackup(tasks), updates.watch, apps.watch],
    renewing(apps, tasks, renewal),
  ])
  try {
    const tls = join(config.dataDir, 'tls')
    const app = await createApp({
      core,
      ...{ tasks, apps, actions, chats, consoles, helper, hosts, placing, updates },
      restorer: { prepare: (wish) => prepareRestore(config, log, wish), restart },
      trustedProxies: config.trustedProxies,
      strict: !secure,
      ...(secure && { certificate: await certificateFor(config.origin.hostname, tls) }),
      ...(web && { web }),
    })
    const address = await app.listen({ host, port })
    updates.greet()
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
        consoles.close()
        const work = Promise.all([schedule.stop(), tasks.stop(), apps.stop(), chats.close()])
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

import { join } from 'node:path'
import { text } from 'node:stream/consumers'
import { ConfigError, readConfig } from './config.ts'
import { MigrationError } from './db/open.ts'
import { createLog } from './log.ts'
import {
  addHost,
  backUp,
  newKey,
  resetAccess,
  restore,
  serve,
  showBackups,
  stopOnSignal,
} from './start.ts'

const log = createLog()
const releases = new URL(
  'https://api.github.com/repos/santiagotoro2023/let-there-be/releases/latest',
)

try {
  const [command, ...words] = process.argv.slice(2)
  const config = readConfig(process.env)
  if (command === undefined) {
    const web = join(import.meta.dirname, '../../web/dist')
    // Beside /data in deploy/compose.yaml. Whoever runs the image without them updates by hand.
    const update = { releases, requestDir: '/request', updatesDir: '/updates' }
    stopOnSignal(await serve(config, log, { port: 8443, web, update }))
  } else if (command === 'reset-access' && words.length > 0) {
    // For the person at the console, not for the log, where the link would stay.
    process.stdout.write(`${await resetAccess(config, log, words.join(' '))}\n`)
  } else if (command === 'new-key' && words.length === 0) {
    process.stdout.write(`${await newKey(config, log)}\n`)
  } else if (command === 'backup' && words.length <= 1) {
    const reason = words[0] === 'update' ? 'update' : 'manual'
    process.stdout.write(`${await backUp(config, log, reason)}\n`)
  } else if (command === 'add-host' && words.length === 0) {
    // From the standard input, so that no list of programs shows the key.
    process.stdout.write(`${await addHost(config, log, await text(process.stdin))}\n`)
  } else if (command === 'backups' && words.length === 0) {
    process.stdout.write(`${await showBackups(config)}\n`)
  } else if (command === 'restore' && words[0] !== undefined && words.length === 1) {
    process.stdout.write(`${await restore(config, log, words[0])}\n`)
  } else {
    throw new ConfigError(
      'Unknown command. There are: reset-access <name>, new-key, add-host, backup, backups and restore <ID or "latest">',
    )
  }
} catch (error) {
  // Whoever set it up wrongly reads one sentence, not a stack trace.
  if (error instanceof ConfigError) log.fatal(error.message)
  else if (error instanceof MigrationError) log.fatal({ cause: error.cause }, error.message)
  else log.fatal({ err: error }, 'could not start')
  process.exitCode = 1
}

import { join } from 'node:path'
import { ConfigError, readConfig } from './config.ts'
import { MigrationError } from './db/open.ts'
import { createLog } from './log.ts'
import { newKey, resetAccess, start, stopOnSignal } from './start.ts'

const log = createLog()

try {
  const [command, ...words] = process.argv.slice(2)
  const config = readConfig(process.env)
  if (command === undefined) {
    const web = join(import.meta.dirname, '../../web/dist')
    stopOnSignal(await start(config, log, { port: 8443, web }))
  } else if (command === 'reset-access' && words.length > 0) {
    // For the person at the console, not for the log, where the link would stay.
    process.stdout.write(`${await resetAccess(config, log, words.join(' '))}\n`)
  } else if (command === 'new-key' && words.length === 0) {
    process.stdout.write(`${await newKey(config, log)}\n`)
  } else {
    throw new ConfigError('Unknown command. There are two: reset-access <name> and new-key')
  }
} catch (error) {
  // Whoever set it up wrongly reads one sentence, not a stack trace.
  if (error instanceof ConfigError) log.fatal(error.message)
  else if (error instanceof MigrationError) log.fatal({ cause: error.cause }, error.message)
  else log.fatal({ err: error }, 'could not start')
  process.exitCode = 1
}

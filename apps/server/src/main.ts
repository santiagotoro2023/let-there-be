import { join } from 'node:path'
import { ConfigError, readConfig } from './config.ts'
import { MigrationError } from './db/open.ts'
import { createLog } from './log.ts'
import { start, stopOnSignal } from './start.ts'

const log = createLog()

try {
  const web = join(import.meta.dirname, '../../web/dist')
  stopOnSignal(await start(readConfig(process.env), log, { port: 8443, web }))
} catch (error) {
  // Whoever set it up wrongly reads one sentence, not a stack trace.
  if (error instanceof ConfigError) log.fatal(error.message)
  else if (error instanceof MigrationError) log.fatal({ cause: error.cause }, error.message)
  else log.fatal({ err: error }, 'could not start')
  process.exitCode = 1
}

import type { Logger } from 'pino'
import type { Db } from '../db/open.ts'
import type { Vault } from './vault.ts'

/** What every part of the core needs. Handed in, so that tests can bring their own clock. */
export interface Core {
  db: Db
  vault: Vault
  log: Logger
  origin: URL
  /** Pictures that people have brought along. */
  uploadsDir: string
  backupDir: string
  now: () => Date
  /** Lets the server call programs on this machine: fakes and tests. */
  allowLocal: boolean
}

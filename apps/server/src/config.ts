import {
  closeSync,
  fsyncSync,
  ftruncateSync,
  openSync,
  readFileSync,
  statSync,
  writeSync,
} from 'node:fs'
import { isIP } from 'node:net'
import { z } from 'zod'

/** Says in one line which value is wrong and what to do. The server then does not start. */
export class ConfigError extends Error {
  override name = 'ConfigError'
}

export interface Config {
  /** The normal address, for example `https://home.example.ch`. */
  origin: URL
  /** Whose forwarded headers count. */
  trustedProxies: readonly string[]
  /** One. Two while the key is being changed, the newer one last. */
  masterKeys: readonly Buffer[]
  masterKeyFile: string
  backupDir: string
  dataDir: string
}

const prefix = 'LET_THERE_BE_'

const address = z.string().transform((text, context) => {
  const url = URL.parse(text)
  if (url?.protocol === 'https:' && text.replace(/\/$/, '') === url.origin) return url
  context.addIssue('has to be an https address without a path, like https://home.example.ch')
  return z.NEVER
})

const proxies = z
  .string()
  .default('')
  .transform((text) =>
    text
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean),
  )
  .refine((all) => all.every((one) => isIP(one) !== 0), {
    error: 'has to be the IP address of NGINX, or several with commas between them',
  })

const path = z.string().startsWith('/', 'has to be a full path that starts with /')

const settings = z.strictObject({
  LET_THERE_BE_ORIGIN: address,
  LET_THERE_BE_TRUSTED_PROXY: proxies,
  LET_THERE_BE_MASTER_KEY_FILE: path,
  LET_THERE_BE_BACKUP_DIR: path,
})

/** The key lies outside of the data and its backup, and nobody else may read it. */
export function readMasterKeys(file: string): Buffer[] {
  const name = `${prefix}MASTER_KEY_FILE`
  let mode: number
  let content: Buffer
  try {
    mode = statSync(file).mode
    content = readFileSync(file)
  } catch {
    throw new ConfigError(
      `${name}: ${file} cannot be read. Is it mounted, and may this user read it?`,
    )
  }
  if ((mode & 0o077) !== 0) {
    throw new ConfigError(`${name}: others can read ${file}. Run: chmod 600 ${file}`)
  }
  const lines = content.toString('utf8').trim().split(/\s+/)
  const keys = lines.map((line) => Buffer.from(line, 'base64'))
  if (keys.length > 2 || keys.some((key) => key.length !== 32)) {
    // Never quotes the content.
    throw new ConfigError(
      `${name}: ${file} does not hold a key. Make one with: openssl rand -base64 32 > ${file}`,
    )
  }
  return keys
}

/** Writes and waits until the disk has it. */
function write(file: string, flags: 'a' | 'r+', text: string, last: boolean): void {
  const handle = openSync(file, flags)
  try {
    writeSync(handle, text)
    fsyncSync(handle)
    if (last) {
      ftruncateSync(handle, text.length)
      fsyncSync(handle)
    }
  } finally {
    closeSync(handle)
  }
}

/**
 * Puts the new key beside the old one. The file itself stays the same, because Docker may have
 * mounted exactly this file, and then it cannot be exchanged for another.
 */
export function addMasterKey(file: string, key: Buffer): void {
  const ends = readFileSync(file, 'utf8').endsWith('\n')
  write(file, 'a', `${ends ? '' : '\n'}${key.toString('base64')}\n`, false)
}

/** Only this one is left. Whenever it is interrupted, a key that counts stands in the file. */
export function keepMasterKey(file: string, key: Buffer): void {
  write(file, 'r+', `${key.toString('base64')}\n`, true)
}

/** Refuses unknown names too: a typing error would otherwise be a setting that silently does nothing. */
export function readConfig(env: NodeJS.ProcessEnv, dataDir = '/data'): Config {
  const own = Object.fromEntries(Object.entries(env).filter(([name]) => name.startsWith(prefix)))
  const read = settings.safeParse(own)
  if (!read.success) {
    throw new ConfigError(
      read.error.issues
        .map((issue) => {
          if (issue.code === 'unrecognized_keys') return `${issue.keys.join(', ')}: unknown setting`
          const name = issue.path.join('.')
          return own[name] === undefined ? `${name}: missing` : `${name}: ${issue.message}`
        })
        .join('\n'),
    )
  }
  if (env.TZ) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: env.TZ })
    } catch {
      throw new ConfigError(`TZ: "${env.TZ}" is no time zone. Use a name like Europe/Zurich`)
    }
  }
  const values = read.data
  return {
    origin: values.LET_THERE_BE_ORIGIN,
    trustedProxies: values.LET_THERE_BE_TRUSTED_PROXY,
    masterKeys: readMasterKeys(values.LET_THERE_BE_MASTER_KEY_FILE),
    masterKeyFile: values.LET_THERE_BE_MASTER_KEY_FILE,
    backupDir: values.LET_THERE_BE_BACKUP_DIR,
    dataDir,
  }
}

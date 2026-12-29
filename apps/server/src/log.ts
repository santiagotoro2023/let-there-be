import { pino, stdSerializers, type DestinationStream, type Logger } from 'pino'

/** Names of fields whose value never reaches the log, wherever they lie. Compared without case, - and _. */
const secretNames =
  /^(?:.*(?:password|passphrase|secret|token|apikey|privatekey|masterkey|credentials?|cookie)|authorization|csrf|totp|otp|recoverycodes?|setupcode|ciphertext)$/

export const removed = '[removed]'

export const isSecret = (name: string) =>
  secretNames.test(name.toLowerCase().replaceAll(/[-_]/g, ''))

/** Values this process has held in its hands, in the forms in which they could turn up elsewhere. */
const known = new Set<string>()
let pattern: RegExp | undefined
const mostKnown = 5000
/** Shorter ones would black out half of every sentence. Their field names still give them away. */
const shortest = 6

/**
 * From now on this value never appears in a log, an error or the activity. The vault calls it for
 * everything it opens or closes: a service may repeat a password in its error message.
 */
export function hide(value: string): void {
  if (value.length < shortest) return
  const before = known.size
  for (const form of [value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1)]) {
    known.add(form)
  }
  if (known.size === before) return
  for (const oldest of known) {
    if (known.size <= mostKnown) break
    known.delete(oldest)
  }
  // The longest first: one may contain another.
  const all = [...known].sort((one, other) => other.length - one.length)
  pattern = new RegExp(all.map((one) => RegExp.escape(one)).join('|'), 'g')
}

export const withoutValues = (text: string): string =>
  pattern ? text.replaceAll(pattern, removed) : text

/** A copy without secrets. Goes only as deep as anybody reads a log. */
export function withoutSecrets(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return withoutValues(value)
  if (value === null || typeof value !== 'object') return value
  if (depth > 6) return '[deep]'
  if (value instanceof Error) return withoutSecrets(stdSerializers.err(value), depth + 1)
  if (value instanceof Date) return value
  if (ArrayBuffer.isView(value)) return `[${String(value.byteLength)} bytes]`
  if (Array.isArray(value)) return value.map((one) => withoutSecrets(one, depth + 1))
  return Object.fromEntries(
    Object.entries(value).map(([name, inner]) => [
      name,
      isSecret(name) && inner !== undefined ? removed : withoutSecrets(inner, depth + 1),
    ]),
  )
}

/** JSON to standard output. */
export function createLog(
  destination: DestinationStream = pino.destination(1),
  level = 'info',
): Logger {
  const log = pino(
    {
      level,
      base: null,
      timestamp: () => `,"time":"${new Date().toISOString()}"`,
      // Errors are already turned into text by withoutSecrets.
      serializers: { err: (error: unknown) => error },
      formatters: {
        level: (label) => ({ level: label }),
        log: (fields) => withoutSecrets(fields) as Record<string, unknown>,
      },
    },
    // The finished line once more: a value may also stand in the message.
    {
      write: (line) => {
        destination.write(withoutValues(line))
      },
    },
  )
  // pino does not send the fields of a child through the formatters. Every child inherits this.
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the right `this` below
  const makeChild = log.child
  log.child = function (this: Logger, bindings: object, options: object) {
    return makeChild.call(this, withoutSecrets(bindings) as Record<string, unknown>, options)
  } as typeof log.child
  return log
}

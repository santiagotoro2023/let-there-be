import { pino, stdSerializers, type DestinationStream, type Logger } from 'pino'

/** Names of fields whose value never reaches the log, wherever they lie. Compared without case, - and _. */
const secretNames =
  /^(?:.*(?:password|passphrase|secret|token|apikey|privatekey|masterkey|credentials?|cookie)|authorization|csrf|totp|otp|recoverycodes?|setupcode|ciphertext)$/

export const removed = '[removed]'

const isSecret = (name: string) => secretNames.test(name.toLowerCase().replaceAll(/[-_]/g, ''))

/** A copy without secrets. Goes only as deep as anybody reads a log. */
export function withoutSecrets(value: unknown, depth = 0): unknown {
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
export function createLog(destination?: DestinationStream, level = 'info'): Logger {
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
    destination ?? pino.destination(1),
  )
  // pino does not send the fields of a child through the formatters. Every child inherits this.
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with the right `this` below
  const makeChild = log.child
  log.child = function (this: Logger, bindings: object, options: object) {
    return makeChild.call(this, withoutSecrets(bindings) as Record<string, unknown>, options)
  } as typeof log.child
  return log
}

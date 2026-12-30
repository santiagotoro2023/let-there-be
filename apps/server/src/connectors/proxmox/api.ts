import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import type { HttpAnswer } from '../../core/http.ts'
import type { Arriving, ConnectionContext, Listener } from '../contract.ts'

/** How one speaks with Proxmox VE. Every sentence it says here was seen on version 9.3.1. */

type Context = Pick<ConnectionContext<unknown>, 'http' | 'address' | 'signal' | 'credentials'>

export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'
export interface Call {
  method?: Method
  path: string
  /** For a question they go into the address, otherwise into the body. */
  values?: Readonly<Record<string, string | number | boolean | readonly string[] | undefined>>
}

const envelope = z.object({
  data: z.unknown(),
  message: z.string().optional(),
  /** What it has written down and not done yet. */
  changes: z.string().nullish(),
  total: z.coerce.number().nullish(),
  errors: z.record(z.string(), z.unknown()).optional(),
})

/** What stands between two slashes: names of storages and tasks have colons and slashes in them. */
export const path = (parts: TemplateStringsArray, ...values: readonly string[]): string =>
  parts.reduce((all, part, i) => `${all}${encodeURIComponent(values[i - 1] ?? '')}${part}`)

const permission = /Permission check failed \(([^,()]+), ([^)]+)\)/

/** What Proxmox says, as a problem of ours. Its own words are kept: they mostly say what to do. */
export function refusal(status: number, text: string): Problem {
  const words = text.trim().slice(0, 500)
  const missing = permission.exec(words)
  if (missing) {
    const [, place = '', right = ''] = missing
    return new Problem('forbidden', { permission: right, detail: place })
  }
  // Somebody else was faster.
  if (/^(checksum mismatch|detected modified configuration)/.test(words))
    return new Problem('conflict')
  // For some seconds after a stop, or while it is being made, backed up or moved.
  if (/^can't lock file '.+' - got timeout|^(VM|CT) is locked/.test(words)) {
    return new Problem('conflict', { detail: 'busy' })
  }
  if (status === 401) return new Problem('credential_rejected', { detail: words })
  if (status === 403) return new Problem('forbidden', { permission: words })
  if (/Configuration file '.+' does not exist|unable to find configuration file/.test(words)) {
    return new Problem('not_found', { detail: 'no_machine' })
  }
  // Another node of the cluster was meant, and this one did not get through to it.
  if (status >= 595) return new Problem('unreachable', { detail: words || 'node' })
  if (status === 501) return new Problem('unsupported_version', { detail: words })
  if (words) return new Problem('refused', { detail: words })
  return new Problem('unreachable', { detail: `status ${String(status)}` })
}

/** The address may have a path, behind a proxy for example. */
export const urlOf = ({ address }: Pick<Context, 'address'>, to: string): URL =>
  new URL(`${address.pathname.replace(/\/$/, '')}${to}`, address)

export const keyOf = ({ credentials }: Pick<Context, 'credentials'>): string =>
  `PVEAPIToken=${credentials.token ?? ''}=${credentials.secret ?? ''}`

/** One question, one answer. */
export const ask = async <Answer>(
  context: Context,
  call: Call,
  schema: z.ZodType<Answer>,
): Promise<Answer> => (await askWhole(context, call, schema)).data

interface Whole<Answer> {
  data: Answer
  changes: string | null
  /** Of a log: how many lines there are. */
  total: number | null
}

/** With what waits to be done. */
export async function askWhole<Answer>(
  context: Context,
  { method = 'GET', path: to, values = {} }: Call,
  schema: z.ZodType<Answer>,
): Promise<Whole<Answer>> {
  const { http, signal } = context
  const given = Object.entries(values).flatMap(([name, value]) =>
    value === undefined
      ? []
      : [[name, typeof value === 'boolean' ? Number(value) : value] as const],
  )
  const url = urlOf(context, `/api2/json${to}`)
  const inAddress = method === 'GET' || method === 'DELETE'
  if (inAddress) for (const [name, value] of given) url.searchParams.set(name, String(value))
  const answer = await http.send(url, {
    ...{ method, signal },
    headers: {
      authorization: keyOf(context),
      ...(!inAddress && { 'content-type': 'application/json' }),
    },
    ...(!inAddress && { body: JSON.stringify(Object.fromEntries(given)) }),
  })
  return readAnswer(answer, schema)
}

function readAnswer<Answer>(answer: HttpAnswer, schema: z.ZodType<Answer>): Whole<Answer> {
  let value: unknown
  try {
    value = JSON.parse(answer.body.toString())
  } catch {
    if (answer.status >= 400) throw refusal(answer.status, '')
    // Something answers there, but it is not Proxmox.
    throw new Problem('unsupported_version')
  }
  const whole = envelope.safeParse(value)
  if (answer.status >= 300) {
    const { message = '', errors = {} } = whole.data ?? {}
    // "Parameter verification failed." alone helps nobody.
    const fields = Object.entries(errors).map(([name, text]) => `${name}: ${String(text).trim()}`)
    throw refusal(answer.status, fields.length > 0 ? fields.join('\n') : message)
  }
  const result = whole.success ? schema.safeParse(whole.data.data) : whole
  if (!result.success) throw new Problem('unsupported_version', {}, { cause: result.error })
  const { changes = null, total = null } = whole.data ?? {}
  return { data: result.data, changes, total }
}

export const nothing = z.unknown().transform(() => undefined)

/** `UPID:<node>:<process>:…`: under this name a node knows what it has begun. */
export const upid = z.string().regex(/^UPID:[^:]+:/)
export const nodeOf = (task: string): string => task.split(':')[1] ?? ''

/** Begins something that takes a while. HTTP 200 only means that it has begun. */
export const begin = (context: Context, call: Call): Promise<string> =>
  ask(context, { method: 'POST', ...call }, upid)

/**
 * The same with a file. Proxmox wants to know its size before it begins, and the values before the
 * file.
 */
export async function beginWithFile(
  context: Context,
  to: string,
  { values, name, file }: { values: Record<string, string>; name: string; file: Arriving },
): Promise<string> {
  const { http, signal } = context
  const boundary = `let-there-be-${randomUUID()}`
  const part = (about: string) => `--${boundary}\r\nContent-Disposition: form-data; ${about}\r\n`
  const head = Buffer.from(
    [
      ...Object.entries(values).map(([key, value]) => `${part(`name="${key}"`)}\r\n${value}\r\n`),
      `${part(`name="filename"; filename="${name}"`)}Content-Type: application/octet-stream\r\n\r\n`,
    ].join(''),
  )
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`)
  async function* body() {
    yield head
    for await (const bytes of file.stream) yield bytes as Buffer
    yield tail
  }
  const answer = await http.send(urlOf(context, `/api2/json${to}`), {
    ...{ method: 'POST', signal, body: Readable.from(body()) },
    headers: {
      authorization: keyOf(context),
      'content-type': `multipart/form-data; boundary=${boundary}`,
      'content-length': String(head.length + file.size + tail.length),
    },
  })
  return readAnswer(answer, upid).data
}

const taskState = z.object({ status: z.string(), exitstatus: z.string().optional() })
const taskLog = z.array(z.object({ n: z.coerce.number(), t: z.string() }))

const units = { B: 0, KiB: 1, MiB: 2, GiB: 3, TiB: 4 } as const
/** `transferred 1.2 GiB of 3.0 GiB (40.27%)`, `39% (1.2 GiB of 3.0 GiB) in 3s`. */
const amounts = /([\d.]+) ([KMGT]?i?B) of ([\d.]+) ([KMGT]?i?B)/
export function progressIn(line: string): { done: number; total: number } | undefined {
  const [, done, doneUnit = '', total, totalUnit = ''] = amounts.exec(line) ?? []
  const size = (value: string | undefined, unit: string) =>
    unit in units ? Math.round(Number(value) * 1024 ** units[unit as keyof typeof units]) : NaN
  const found = { done: size(done, doneUnit), total: size(total, totalUnit) }
  return found.done >= 0 && found.total > 0 ? found : undefined
}

export const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason as Error)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
    if (signal.aborted) stop()
  })

/** So many missed answers in a row are no longer the web server of the host starting again. */
const mostMissed = 30

/** Waits until a task is over, and passes on what it says. Throws why it failed. */
export async function followTask(
  context: Context,
  task: string,
  { say, measure }: Listener,
): Promise<void> {
  const base = path`/nodes/${nodeOf(task)}/tasks/${task}`
  let read = 0
  let missed = 0
  let last = ''
  // Most are over at once, and the others take minutes.
  let every = 100
  const readLog = async () => {
    for (;;) {
      const values = { start: read, limit: 500 }
      const lines = await ask(context, { path: `${base}/log`, values }, taskLog)
      // It says "no content" as long as there is none.
      const real = lines.filter(({ n, t }) => n > read && t !== 'no content')
      for (const { n, t } of real) {
        read = n
        const progress = progressIn(t)
        if (progress) measure(progress)
        else if (t) {
          say(t)
          last = t
        }
      }
      if (lines.length < 500) return
    }
  }
  for (;;) {
    try {
      const { status, exitstatus = '' } = await ask(context, { path: `${base}/status` }, taskState)
      await readLog()
      missed = 0
      if (status === 'stopped') {
        if (exitstatus === 'OK' || exitstatus.startsWith('WARNINGS')) return
        // It was not told more than that it is over: then its last line says why.
        throw refusal(500, exitstatus === 'unexpected status' ? last : exitstatus || 'stopped')
      }
    } catch (error) {
      const isAway =
        error instanceof Problem && ['unreachable', 'timeout'].includes(error.body.code)
      if (!isAway || context.signal.aborted || ++missed > mostMissed) throw error
    }
    await pause(every, context.signal)
    every = Math.min(1000, every * 1.5)
  }
}

/** For what nobody wants to read. */
export const quiet: Listener = { say: () => undefined, measure: () => undefined }

/** Something that takes only a moment, although Proxmox makes a task of it. */
export async function doNow(context: Context, call: Call): Promise<void> {
  await followTask(context, await begin(context, call), quiet)
}

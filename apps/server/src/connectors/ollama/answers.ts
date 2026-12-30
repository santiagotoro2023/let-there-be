import {
  modelAbilities,
  modelParameters,
  ollamaMachine,
  type CloudAccount,
  type CloudUse,
  type ModelParameters,
} from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import type { ConnectionContext, Listener, Piece } from '../contract.ts'

/** Only what we use. What a new version adds does no harm, what it takes away is noticed here. */

/** An ability that we do not know yet is left out instead of breaking the page. */
const abilities = z
  .array(z.string())
  .default([])
  .transform((all) => modelAbilities.filter((known) => all.includes(known)))

const details = z.object({
  parent_model: z.string().default(''),
  family: z.string().default(''),
  parameter_size: z.string().default(''),
  quantization_level: z.string().default(''),
  context_length: z.number().optional(),
})

export const version = z.object({ version: z.string() })

/** What our agent says about the machine that it is on (`agent/ollama.go`). */
export const onMachine = z.object(ollamaMachine.shape)

export const tags = z.object({
  models: z.array(
    z.object({
      name: z.string(),
      modified_at: z.string(),
      size: z.number(),
      remote_host: z.string().default(''),
      details,
      capabilities: abilities,
    }),
  ),
})

export const ps = z.object({
  models: z.array(
    z.object({
      name: z.string(),
      size: z.number(),
      size_vram: z.number(),
      expires_at: z.string(),
      context_length: z.number().default(0),
    }),
  ),
})

export const show = z.object({
  parameters: z.string().default(''),
  template: z.string().default(''),
  system: z.string().default(''),
  licenses: z.array(z.string()).default([]),
  renderer: z.string().default(''),
  parser: z.string().default(''),
  requires: z.string().default(''),
  details,
  messages: z
    .array(z.object({ role: z.enum(['system', 'user', 'assistant']), content: z.string() }))
    .default([]),
  thinking: z
    .object({
      values: z.array(z.union([z.boolean(), z.string()])),
      default: z.union([z.boolean(), z.string()]).nullable().default(null),
    })
    .nullable()
    .default(null),
  model_info: z.record(z.string(), z.unknown()).default({}),
  capabilities: abilities,
})

export const recommendations = z.object({
  recommendations: z.array(
    z.object({
      model: z.string(),
      description: z.string().default(''),
      vram_bytes: z.number().optional(),
    }),
  ),
})

export const status = z.object({
  cloud: z.object({
    disabled: z.boolean(),
    source: z
      .enum(['none', 'env', 'config', 'both'])
      .transform((source) =>
        source === 'none'
          ? 'nobody'
          : source === 'env'
            ? 'environment'
            : source === 'config'
              ? 'file'
              : source,
      ),
  }),
})

const user = z.object({ name: z.string(), email: z.string(), plan: z.string().default('') })
const stranger = z.object({ signin_url: z.string().default('') })

const spent = z.object({
  request_count: z.number(),
  usage_usd: z.number().nullable().default(null),
  input_tokens: z.number().default(0),
  output_tokens: z.number().default(0),
})
type Spent = z.infer<typeof spent>
export const usage = z.object({
  totals: spent.extend({ groups: z.array(spent.extend({ model: z.string() })).default([]) }),
  buckets: z.array(spent.extend({ from: z.string() })),
})
export const webResults = z.object({
  results: z.array(z.object({ title: z.string(), url: z.string(), content: z.string() })),
})
export const webPage = z.object({ title: z.string(), content: z.string() })

const remaining = z.object({ remaining_percent: z.number(), resets_at: z.string() })
export const balance = z.object({
  included: z.union([
    z.object({
      balance_usd: z.number(),
      allowance_usd: z.number(),
      period: z.object({ until: z.string() }),
    }),
    z.object({ session: remaining, weekly: remaining }),
  ]),
  purchased: z.object({ balance_usd: z.number() }),
})

const failure = z.object({ error: z.string() })
const progress = z.object({
  status: z.string().default(''),
  digest: z.string().optional(),
  total: z.number().optional(),
  completed: z.number().default(0),
})

export const rendered = z.object({
  _debug_info: z.object({ rendered_template: z.string() }),
})
const word = z.object({ token: z.string(), logprob: z.number() })
export const generated = z.object({
  response: z.string().default(''),
  thinking: z.string().default(''),
  logprobs: z.array(word.extend({ top_logprobs: z.array(word).default([]) })).default([]),
})
export const embedded = z.object({
  embeddings: z.tuple([z.array(z.number()), z.array(z.number())]),
})

/** The angle between two rows of numbers says how much two texts have in common. */
export function alike(one: readonly number[], two: readonly number[]): number {
  const times = (a: readonly number[], b: readonly number[]) =>
    a.reduce((sum, value, at) => sum + value * (b[at] ?? 0), 0)
  const size = Math.sqrt(times(one, one) * times(two, two))
  return size === 0 ? 0 : Math.min(1, Math.max(0, times(one, two) / size))
}

/** One line of a conversation. The last one says how it went. Times are in nanoseconds. */
const chatLine = z.object({
  message: z
    .object({
      content: z.string().default(''),
      thinking: z.string().default(''),
      tool_calls: z
        .array(
          z.object({
            function: z.object({ name: z.string(), arguments: z.unknown().default({}) }),
          }),
        )
        .default([]),
    })
    .default({ content: '', thinking: '', tool_calls: [] }),
  done: z.boolean().default(false),
  done_reason: z.string().default(''),
  load_duration: z.number().default(0),
  prompt_eval_count: z.number().default(0),
  prompt_eval_duration: z.number().default(0),
  eval_count: z.number().default(0),
  eval_duration: z.number().default(0),
})

const toMs = (nanoseconds: number): number => Math.round(nanoseconds / 1e6)

/** What it says, piece by piece. */
export async function* pieces(lines: AsyncIterable<unknown>): AsyncGenerator<Piece, void> {
  for await (const line of lines) {
    const { message, done, ...rest } = chatLine.parse(line)
    if (message.thinking) yield { thinking: message.thinking }
    if (message.content) yield { text: message.content }
    if (message.tool_calls.length > 0) {
      yield {
        calls: message.tool_calls.map(({ function: { name, arguments: input } }) => ({
          name,
          input,
        })),
      }
    }
    if (!done) continue
    yield {
      facts: {
        ...{ tokens: rest.eval_count, writingMs: toMs(rest.eval_duration) },
        ...{ read: rest.prompt_eval_count, readingMs: toMs(rest.prompt_eval_duration) },
        ...{ loadingMs: toMs(rest.load_duration), isCut: rest.done_reason === 'length' },
      },
    }
    return
  }
  // Ollama was stopped in the middle.
  throw new Problem('unreachable', { detail: 'ended early' })
}

/** What Ollama says, as a problem of ours. Its own words are kept for whoever can use them. */
function refusal(status: number, text: string): Problem {
  let detail = ''
  try {
    detail = failure.parse(JSON.parse(text)).error.slice(0, 500)
  } catch {
    // A proxy in between answers with a page.
  }
  // Without a sentence it was not Ollama that answered.
  if (status === 404 && detail) return new Problem('not_found', { detail: 'no_model' })
  // Not the address of the Ollama is wrong, but the account it has there.
  if (status === 401 && /unauthorized|invalid credentials|not currently signed in/i.test(detail)) {
    return new Problem('conflict', { detail: 'no_account' })
  }
  if (detail.startsWith('ollama cloud is disabled')) {
    return new Problem('conflict', { detail: 'no_cloud' })
  }
  if (status === 401 || status === 403) return new Problem('credential_rejected', { detail })
  // Its own words say more than any of ours, for example how much memory is missing.
  if (detail) return new Problem('refused', { detail })
  return new Problem('unreachable', { detail: `status ${String(status)}` })
}

type Context = Pick<ConnectionContext<unknown>, 'http' | 'address' | 'signal' | 'credentials'>

/** One that our agent looks after is not open to the network. Its agent passes everything on. */
export const isOurs = ({ credentials }: Pick<Context, 'credentials'>): boolean =>
  credentials.secret !== undefined

/** The address may have a path, behind a proxy for example. */
export const at = (context: Pick<Context, 'address' | 'credentials'>, path: string): URL => {
  const { address } = context
  const before = isOurs(context) ? '/v1/ollama' : address.pathname.replace(/\/$/, '')
  return new URL(`${before}${path}`, address)
}

const asJson = (context: Context, method: string, body?: unknown) => ({
  method,
  headers: {
    ...(isOurs(context) && { authorization: `Bearer ${context.credentials.secret ?? ''}` }),
    ...(body !== undefined && { 'content-type': 'application/json' }),
  },
  ...(body !== undefined && { body: JSON.stringify(body) }),
})

/** One question, one answer. */
export async function ask<Answer>(
  context: Context,
  { method = 'GET', path, body }: { method?: string; path: string; body?: unknown },
  schema: z.ZodType<Answer>,
): Promise<Answer> {
  const { signal } = context
  const answer = await context.http.send(at(context, path), {
    ...asJson(context, method, body),
    signal,
  })
  const text = answer.body.toString()
  if (answer.status >= 300) throw refusal(answer.status, text)
  let value: unknown
  try {
    value = text ? JSON.parse(text) : undefined
  } catch {
    // Something answers there, but it is not Ollama.
    throw new Problem('unsupported_version')
  }
  const result = schema.safeParse(value)
  if (!result.success) throw new Problem('unsupported_version', {}, { cause: result.error })
  return result.data
}

/** Its own answer to "who are you" is a refusal that says where to sign in. */
export async function askAccount(context: Context): Promise<CloudAccount['account']> {
  const { signal } = context
  const answer = await context.http.send(at(context, '/api/me'), {
    ...asJson(context, 'POST'),
    signal,
  })
  let value: unknown
  try {
    value = JSON.parse(answer.body.toString())
  } catch {
    throw new Problem('unsupported_version')
  }
  if (answer.status === 401) {
    const signIn = stranger.safeParse(value).data?.signin_url ?? ''
    // Somebody will open it. A service must not be able to send them anywhere else.
    return { state: 'out', signIn: signIn.startsWith('https://ollama.com/') ? signIn : null }
  }
  if (answer.status >= 300) return { state: 'unknown' }
  const known = user.safeParse(value)
  if (!known.success) throw new Problem('unsupported_version', {}, { cause: known.error })
  return { state: 'in', ...known.data }
}

const spentAs = ({ request_count, usage_usd, input_tokens, output_tokens }: Spent) => ({
  ...{ requests: request_count, value: usage_usd },
  ...{ read: input_tokens, written: output_tokens },
})

/** Older plans have limits in per cent instead of credits. */
export const useOf = (
  { totals, buckets }: z.infer<typeof usage>,
  { included, purchased }: z.infer<typeof balance>,
): CloudUse => ({
  included:
    'session' in included
      ? {
          kind: 'limits',
          session: {
            left: included.session.remaining_percent,
            resetsAt: included.session.resets_at,
          },
          weekly: { left: included.weekly.remaining_percent, resetsAt: included.weekly.resets_at },
        }
      : {
          ...{ kind: 'credits', left: included.balance_usd, of: included.allowance_usd },
          until: included.period.until,
        },
  bought: purchased.balance_usd,
  total: spentAs(totals),
  steps: buckets.map((bucket) => ({ from: bucket.from, ...spentAs(bucket) })),
  models: totals.groups.map((group) => ({ name: group.model, ...spentAs(group) })),
})

/** One object per line, until it is done or something went wrong. */
export async function* follow(
  context: Context,
  path: string,
  body: unknown,
): AsyncGenerator<unknown, void, undefined> {
  const { signal } = context
  const { status, lines } = await context.http.stream(at(context, path), {
    ...asJson(context, 'POST', body),
    signal,
  })
  for await (const line of lines) {
    if (status >= 300) throw refusal(status, line)
    let value: unknown
    try {
      value = JSON.parse(line)
    } catch {
      throw new Problem('unsupported_version')
    }
    // It has said "200" long ago. What went wrong afterwards stands in a line of its own.
    const wrong = failure.safeParse(value)
    if (wrong.success) throw asFailure(wrong.data.error)
    yield value
  }
  if (status >= 300) throw refusal(status, '')
}

const asFailure = (error: string): Problem =>
  /not found|does not exist/i.test(error)
    ? new Problem('not_found', { detail: 'no_model' })
    : new Problem('refused', { detail: error.slice(0, 500) })

/** Says each step once. How far it is goes elsewhere: a download would otherwise fill the log. */
export async function report(
  steps: AsyncIterable<unknown>,
  { say, measure }: Listener,
): Promise<void> {
  let last = ''
  /** It names the parts of a model one after the other, each with its own size. */
  const parts = new Map<string, { done: number; total: number }>()
  for await (const step of steps) {
    const { status, digest, total, completed } = progress.parse(step)
    if (status !== last) say(status)
    last = status
    if (digest === undefined || total === undefined) continue
    parts.set(digest, { done: completed, total })
    const sum = (of: 'done' | 'total') => parts.values().reduce((all, part) => all + part[of], 0)
    measure({ done: sum('done'), total: sum('total') })
  }
  if (last !== 'success') throw new Problem('unreachable', { detail: 'ended early' })
}

/** `stop    "END"` and so on, one per line, as Ollama writes them out. */
export function readParameters(text: string): Partial<ModelParameters> {
  const found: Record<string, unknown> = {}
  const stops: string[] = []
  for (const line of text.split('\n')) {
    const [, name, rest] = /^(\w+)\s+(.*)$/.exec(line) ?? []
    if (!name || rest === undefined) continue
    let value: unknown = rest
    try {
      value = JSON.parse(rest)
    } catch {
      // Not a number and not in quotes: as it stands.
    }
    if (name === 'stop') stops.push(String(value))
    else found[name] = value
  }
  if (stops.length > 0) found.stop = stops
  // One wrong value, which Ollama lets in, must not hide the others.
  return Object.fromEntries(
    Object.entries(modelParameters.shape).flatMap(([name, schema]) => {
      const result = schema.safeParse(found[name])
      return found[name] !== undefined && result.success ? [[name, result.data]] : []
    }),
  )
}

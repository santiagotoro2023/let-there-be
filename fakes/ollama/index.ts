import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import about from '../../package.json' with { type: 'json' }

/**
 * An Ollama without models of gigabytes (docs/TESTING.md, "Fakes"). It keeps what is done to it.
 * Every sentence and every status in here was recorded from version 0.40.26, `answers/` by
 * `record.ts`. The same tests run against it and against a real one.
 */

type Json = Record<string, unknown>
const recorded = (name: string): Json =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'answers', `${name}.json`), 'utf8')) as Json

const version = recorded('version')
const suggestions = recorded('suggestions')
const show = recorded('show')
const [first] = (recorded('tags') as { models: [Json] }).models

interface Model {
  listed: Json
  shown: Json
}
interface Loaded {
  expires_at: string
  context_length: number
}

const latest = (name: string) =>
  (name.split('/').at(-1) ?? '').includes(':') ? name : `${name}:latest`
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** `stop    "END"`, as it writes parameters out. */
const written = (parameters: Json) =>
  Object.entries(parameters)
    .sort(([one], [two]) => one.localeCompare(two))
    .flatMap(([name, value]) =>
      (Array.isArray(value) ? value : [value]).map(
        (one) =>
          `${name.padEnd(30)} ${typeof one === 'string' ? JSON.stringify(one) : String(one)}`,
      ),
    )
    .join('\n')
const own = {
  ...{ repeat_penalty: 1, stop: ['<|im_start|>', '<|im_end|>'], temperature: 0.6 },
  ...{ top_k: 20, top_p: 0.95 },
}

interface Asked {
  path: string
  body: Json
}

export interface FakeOllama {
  /** Whether it is signed in at ollama.com. `unknown` when it does not get there. */
  account: 'in' | 'out' | 'unknown'
  address: URL
  /** Everything it was asked so far. */
  asked: readonly Asked[]
  close: () => Promise<void>
}

interface Question {
  messages?: { role: string; content: string; tool_name?: string; images?: string[] }[]
  tools?: { function: { name: string } }[]
  options?: { num_predict?: number; num_ctx?: number }
  think?: boolean | string
}

const letters = Array.from({ length: 26 }, (_, at) => String.fromCodePoint(97 + at))
/** Signed out as a real one answered, with another key. The rest is as the documentation has it. */
const stranger = {
  error: 'unauthorized',
  signin_url: 'https://ollama.com/connect?name=fake&key=ZmFrZQ',
}
const user = {
  ...{ id: '0197a5a0-0000-7000-8000-000000000000', email: 'marco@example.org', name: 'marco' },
  plan: 'pro',
}
const balance = {
  included: {
    ...{ balance_usd: 12.5, allowance_usd: 20 },
    period: { from: '2026-12-01T00:00:00Z', until: '2027-01-01T00:00:00Z' },
  },
  purchased: { balance_usd: 5 },
}
/** Every second step has some. */
const usage = (steps: number) => {
  const some = { request_count: 4, usage_usd: 0.25, input_tokens: 8000, output_tokens: 1500 }
  const none = { request_count: 0 }
  const busy = Math.ceil(steps / 2)
  const total = {
    ...{ request_count: 4 * busy, usage_usd: 0.25 * busy },
    ...{ input_tokens: 8000 * busy, output_tokens: 1500 * busy },
  }
  const [hours, granularity] = steps > 24 ? [1, 'hour'] : [24, 'day']
  const at = (step: number) =>
    new Date(Date.UTC(2026, 11, 28) - (steps - step) * hours * 3_600_000).toISOString()
  return {
    ...{
      range: '7d',
      scope: 'self',
      granularity,
      group_by: 'model',
      from: at(0),
      until: at(steps),
    },
    totals: { ...total, groups: [{ model: 'gemma4:31b', ...total }] },
    buckets: Array.from({ length: steps }, (_, step) => ({
      ...{ from: at(step), until: at(step + 1), ...(step % 2 === 0 ? some : none) },
    })),
  }
}

/** What it says to these questions. To any other one it repeats what it was asked. */
const answers: Readonly<Record<string, string>> = {
  count: Array.from({ length: 200 }, (_, index) => String(index + 1)).join(' '),
  markdown: [
    '## A heading',
    'Some **strong** and *quiet* words, `code`, and [a link](https://example.org/).',
    '- one\n- two\n  1. first\n  2. second',
    '```sh\nip addr show\n```',
    '| Name | Size |\n|---|---:|\n| small | 1 |\n| large | 20 |',
    '> somebody else said this',
    '<script>alert(1)</script> ![a picture](https://example.org/track.png)',
  ].join('\n\n'),
}

/**
 * @param options.stepMs How long each step of something slow takes.
 * @param options.embeds Whether it also has a model that compares texts.
 * @param options.sees Whether its model can see pictures. The real small one cannot.
 * @param options.secret Our agent stands before it and wants this (`agent/ollama.go`).
 */
export async function startOllama({
  port = 0,
  stepMs = 5,
  sees = false,
  embeds = false,
  secret = '',
} = {}): Promise<FakeOllama> {
  const withEyes = (model: Json): Json =>
    sees ? { ...model, capabilities: [...(model.capabilities as string[]), 'vision'] } : model
  const models = new Map<string, Model>([
    ['qwen3:0.6b', { listed: withEyes(first), shown: withEyes(show) }],
  ])
  if (embeds) {
    const name = 'all-minilm:22m'
    const capabilities = ['embedding']
    const listed = { ...first, name, model: name, size: 45960996, capabilities }
    models.set(name, { listed, shown: { ...show, capabilities } })
  }
  const loaded = new Map<string, Loaded>()
  /** What it says to the next question instead of an answer. With `path`, only to one of those. */
  let failure: { status: number; error: string; path?: string } | undefined
  const asked: Asked[] = []
  const state: Pick<FakeOllama, 'account'> = { account: 'out' }

  let settings: Record<string, string> = { OLLAMA_HOST: '127.0.0.1:11434' }
  let digest = ''
  /** What the agent says itself. The rest it passes on. */
  const asAgent = (call: string, body: Json): { status: number; value: unknown } => {
    const said = (value: unknown, status = 200) => ({ status, value })
    switch (call) {
      case 'GET /v1/status':
        return said({ version: about.version, modules: ['ollama'], machine: 'ollama' })
      case 'GET /v1/ollama':
        return said({
          ...{ machine: 'ollama', running: true, digest, settings },
          cards: [{ code: '10de:2684', driver: 'nvidia' }],
          ...{ memory: 8 * 2 ** 30, diskFree: 40 * 2 ** 30, diskSize: 64 * 2 ** 30 },
        })
      case 'PUT /v1/ollama': {
        if (body.digest !== digest) return said({ code: 'conflict', detail: 'file_changed' }, 409)
        const wanted = body.settings as Record<string, string>
        if (wanted.OLLAMA_MODELS === '/nowhere') {
          return said({ code: 'refused', detail: 'Ollama does not start with this' }, 422)
        }
        settings = wanted
        digest = createHash('sha256').update(JSON.stringify(wanted)).digest('hex')
        return said({})
      }
      case 'GET /v1/ollama/log':
        return said({
          lines: ['2026-12-30T12:00:00+0100 ollama ollama[1]: Listening on 127.0.0.1'],
        })
      default:
        return said({ code: 'not_found' }, 404)
    }
  }

  const answer = async (request: IncomingMessage, reply: ServerResponse) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    const text = Buffer.concat(chunks).toString()
    const body = (text ? JSON.parse(text) : {}) as Json
    const json = (value: unknown, status = 200) => {
      reply.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
      reply.end(JSON.stringify(value))
    }
    const wrong = (status: number, error: string) => {
      json({ error }, status)
    }
    const lines = async (all: readonly Json[]) => {
      reply.writeHead(200, { 'content-type': 'application/x-ndjson' })
      for (const line of all) {
        if (reply.destroyed) return
        reply.write(`${JSON.stringify(line)}\n`)
        await pause(stepMs)
      }
      reply.end()
    }
    if (secret && !request.url?.startsWith('/__fake/')) {
      if (request.headers.authorization !== `Bearer ${secret}`) {
        json({ code: 'credential_rejected' }, 401)
        return
      }
      if (!request.url?.startsWith('/v1/ollama/api/')) {
        const { status, value } = asAgent(`${request.method ?? ''} ${request.url ?? ''}`, body)
        json(value, status)
        return
      }
      request.url = request.url.replace('/v1/ollama', '')
    }
    if (request.url?.startsWith('/api/')) asked.push({ path: request.url, body })
    const name = latest(typeof body.model === 'string' ? body.model : '')
    const model = models.get(name)
    const call = `${request.method ?? ''} ${request.url ?? ''}`

    if (call === 'POST /__fake/fail') {
      failure = body as unknown as typeof failure
      json({})
      return
    }
    if (failure && (failure.path ?? request.url) === request.url) {
      const { status, error } = failure
      failure = undefined
      wrong(status, error)
      return
    }
    for (const [one, { expires_at }] of loaded) {
      if (Date.parse(expires_at) < Date.now()) loaded.delete(one)
    }

    switch (call) {
      case 'GET /':
        reply.end('Ollama is running')
        return
      case 'GET /api/version':
        json(version)
        return
      case 'GET /api/experimental/model-recommendations':
        json(suggestions)
        return
      case 'GET /api/tags':
        json({ models: [...models.values()].map(({ listed }) => listed).reverse() })
        return
      case 'GET /api/ps':
        json({
          models: [...loaded].map(([one, state]) => ({
            ...models.get(one)?.listed,
            ...{ size: 783663757, size_vram: 0, ...state },
          })),
        })
        return
      case 'POST /api/show':
        if (model) json(model.shown)
        else wrong(404, `model '${name}' not found`)
        return
      case 'POST /api/generate': {
        if (!model) {
          wrong(404, `model '${String(body.model)}' not found`)
          return
        }
        if (typeof body.prompt === 'string' && body.prompt) {
          const { prompt, raw, suffix, options, _debug_render_only: shows } = body
          const { num_predict: most = 128 } = (options ?? {}) as { num_predict?: number }
          const as = (token: string, logprob: number) => ({ token, logprob })
          if (suffix) wrong(400, `registry.ollama.ai/library/${name} does not support insert`)
          else if (shows) {
            const template = raw
              ? prompt
              : `<|im_start|>user\n${prompt}<|im_end|>\n<|im_start|>assistant\n`
            json({ response: '', done: false, _debug_info: { rendered_template: template } })
          } else {
            const all = [' Paris', '.', ' The', ' city', ' lies', ' on', ' the', ' Seine', '.']
            const words = all.slice(0, most)
            const rare = (at: number) => (at === 4 ? -1.6 : -0.1)
            json({
              ...{ model: body.model, response: words.join(''), done: true },
              logprobs: words.map((token, at) => ({
                ...as(token, rare(at)),
                top_logprobs: [as(token, rare(at)), as(' is', -1.2), as(' was', -4)],
              })),
            })
          }
          return
        }
        const { keep_alive: keep = '5m' } = body
        const leaves = keep === 0
        if (leaves) loaded.delete(name)
        else {
          const minutes = typeof keep === 'string' ? Number.parseInt(keep) : 60 * 24 * 365 * 292
          loaded.set(name, {
            expires_at: new Date(Date.now() + minutes * 60_000).toISOString(),
            context_length: 4096,
          })
        }
        json({
          ...{ model: body.model, created_at: new Date().toISOString(), response: '', done: true },
          done_reason: leaves ? 'unload' : 'load',
        })
        return
      }
      case 'POST /api/embed': {
        if (!(model?.listed.capabilities as string[] | undefined)?.includes('embedding')) {
          wrong(501, 'This server does not support embeddings. Start it with `--embeddings`')
          return
        }
        // Each letter counts, so that texts with the same words are alike.
        const numbers = (words: string) =>
          letters.map((letter) => words.toLowerCase().split(letter).length - 1)
        json({ model: body.model, embeddings: (body.input as string[]).map(numbers) })
        return
      }
      case 'POST /api/chat': {
        if (!model) {
          wrong(404, `model '${String(body.model)}' not found`)
          return
        }
        const {
          messages = [],
          options = {},
          think = true,
          tools = [],
        } = body as unknown as Question
        const asked = messages.findLastIndex(({ role }) => role === 'user')
        const { content: last = '', images = [] } = messages[asked] ?? {}
        /** What it has looked up since. The page that somebody asks from comes by itself. */
        const found = messages
          .slice(asked + 1)
          .findLast(({ role, tool_name: name }) => role === 'tool' && name !== 'look_at_page')
        /** "Use the tool alerts", or "Use the tool x with {"name":"y"}". */
        const wish = found ? null : /use the tool ([\w-]+)(?: with (\{.*\}))?/i.exec(last)
        const tool = tools.find((one) => one.function.name === wish?.[1])
        const { num_predict: most = -1, num_ctx = 4096 } = options
        const minutes = Number.parseInt(typeof body.keep_alive === 'string' ? body.keep_alive : '5')
        const expires_at = new Date(Date.now() + minutes * 60_000).toISOString()
        loaded.set(name, { expires_at, context_length: num_ctx })
        const said = found
          ? `It says: ${found.content.slice(0, 1500)}`
          : images.length > 0
            ? `I see ${String(images.length)} pictures of ${String(images.map((one) => Buffer.from(one, 'base64').subarray(0, 2).toString('hex')))}.`
            : (answers[last] ?? `You said: ${last}`)
        const written = tool ? [] : said.split(/(?<= )/)
        const cut = most >= 0 && written.length > most
        const line = (message: Json, more: Json = { done: false }) => ({
          ...{ model: body.model, created_at: new Date().toISOString() },
          ...{ message: { role: 'assistant', content: '', ...message }, ...more },
        })
        await lines([
          ...(think ? ['Somebody ', 'wrote ', 'something.'] : []).map((thinking) =>
            line({ thinking }),
          ),
          ...written.slice(0, cut ? most : undefined).map((content) => line({ content })),
          ...(tool
            ? [
                line({
                  tool_calls: [
                    {
                      id: 'call_1',
                      function: {
                        ...{ index: 0, name: tool.function.name },
                        arguments: JSON.parse(wish?.[2] ?? '{}') as Json,
                      },
                    },
                  ],
                }),
              ]
            : []),
          line(
            {},
            {
              ...{ done: true, done_reason: cut ? 'length' : 'stop' },
              ...{ total_duration: 5_542_269_669, load_duration: 1_074_588_912 },
              ...{ prompt_eval_count: 12, prompt_eval_cached_count: 0 },
              ...{
                prompt_eval_duration: 205_239_000,
                eval_count: 60,
                eval_duration: 4_260_010_000,
              },
            },
          ),
        ])
        return
      }
      case 'POST /api/pull': {
        if (/\s/.test(name)) {
          wrong(400, 'invalid model name')
          return
        }
        if (name.startsWith('nope')) {
          await lines([
            { status: 'pulling manifest' },
            { error: 'pull model manifest: file does not exist' },
          ])
          return
        }
        const total = 522640096
        const digest = 'sha256:7f4030143c1c477224c5434f8272c662a8b042079a0a584f0a27a1684fe2e1fa'
        await lines([
          { status: 'pulling manifest' },
          ...Array.from({ length: 21 }, (_, step) => ({
            ...{ status: 'pulling 7f4030143c1c', digest, total },
            completed: Math.round((total * step) / 20),
          })),
          { status: 'verifying sha256 digest' },
          { status: 'writing manifest' },
          { status: 'success' },
        ])
        // Whoever goes away in the middle has nothing.
        if (reply.destroyed) return
        models.set(name, { listed: { ...first, ...{ name, model: name } }, shown: show })
        return
      }
      case 'POST /api/copy': {
        const from = models.get(latest(String(body.source)))
        const to = String(body.destination)
        if (/\s/.test(to)) wrong(400, `destination "${to}" is invalid`)
        else if (!from) wrong(404, `model "${String(body.source)}" not found`)
        else {
          const as = latest(to)
          models.set(as, { ...from, listed: { ...from.listed, ...{ name: as, model: as } } })
          json({ status: 'success' })
        }
        return
      }
      case 'POST /api/create': {
        const from = models.get(latest(String(body.from)))
        if (!from) {
          await lines([
            { status: 'pulling manifest' },
            { error: 'pull model manifest: file does not exist' },
          ])
          return
        }
        const details = from.listed.details as Json
        const listed = {
          ...from.listed,
          ...{ name, model: name, modified_at: new Date().toISOString() },
          details: { ...details, parent_model: body.from },
        }
        const { system, template, messages, license, parameters, requires } = body
        const shown = {
          ...from.shown,
          ...{ details: listed.details, parameters: written({ ...own, ...(parameters as Json) }) },
          ...(system !== undefined && { system }),
          ...(template !== undefined && { template }),
          ...(messages !== undefined && { messages }),
          ...(requires !== undefined && { requires }),
          ...(license !== undefined && { license, licenses: [license] }),
        }
        models.set(name, { listed, shown })
        await lines([
          { status: `using existing layer ${String(from.listed.digest)}` },
          { status: 'writing manifest' },
          { status: 'success' },
        ])
        return
      }
      case 'GET /api/status':
        json({ cloud: { disabled: false, source: 'none' } })
        return
      case 'POST /api/me':
        if (state.account === 'in') json(user)
        else if (state.account === 'out') json(stranger, 401)
        else json({ error: 'account unavailable' }, 503)
        return
      case 'POST /api/signout':
        if (state.account === 'in') {
          state.account = 'out'
          json(null)
        } else wrong(401, 'you are not currently signed in')
        return
      case 'GET /api/balance':
      case 'GET /api/usage?range=24h&group_by=model':
      case 'GET /api/usage?range=7d&group_by=model':
      case 'GET /api/usage?range=30d&group_by=model':
        if (state.account !== 'in') wrong(401, 'invalid credentials')
        else json(call.endsWith('balance') ? balance : usage(call.includes('24h') ? 25 : 8))
        return
      case 'POST /api/experimental/web_search':
      case 'POST /api/experimental/web_fetch':
        if (state.account !== 'in') wrong(401, 'Unauthorized')
        else if (call.endsWith('fetch')) {
          json({ title: 'Tomatoes', content: 'Water them in the morning.', links: null })
        } else {
          const url = 'https://garden.example.org/tomatoes'
          json({ results: [{ title: 'Tomatoes', url, content: 'All about tomatoes.' }] })
        }
        return
      case 'DELETE /api/delete':
        if (!models.delete(name)) wrong(404, `model '${String(body.model)}' not found`)
        else {
          loaded.delete(name)
          reply.end()
        }
        return
      default:
        reply.writeHead(404, { 'content-type': 'text/plain' }).end('404 page not found')
    }
  }

  const server = createServer((request, reply) => {
    answer(request, reply).catch(() => reply.destroy())
  })
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
  const { port: given } = server.address() as AddressInfo
  return Object.assign(state, {
    asked,
    address: new URL(`http://127.0.0.1:${String(given)}/`),
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve()
        })
        server.closeAllConnections()
      }),
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { address } = await startOllama({ port: Number(process.argv[2] ?? 11434), stepMs: 200 })
  console.log(address.href)
}

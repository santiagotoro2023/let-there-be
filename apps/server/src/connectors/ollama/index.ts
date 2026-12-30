import {
  cloudAccount,
  cloudRange,
  cloudUse,
  languageModel,
  languageModelDetails,
  modelCompare,
  modelCompared,
  modelName,
  modelTried,
  modelTry,
  newLanguageModel,
  ollamaServer,
  ollamaServerChange,
  suggestedModel,
  type LanguageModel,
} from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import { agentStatus, askAgent } from '../agent.ts'
import { action, connector, read, type ConnectionContext } from '../contract.ts'
import {
  alike,
  ask,
  askAccount,
  balance,
  embedded,
  follow,
  generated,
  isOurs,
  onMachine,
  pieces,
  ps,
  readParameters,
  recommendations,
  rendered,
  report,
  show,
  status,
  tags,
  usage,
  useOf,
  version,
  webPage,
  webResults,
} from './answers.ts'

const config = z.strictObject({})
type Config = z.infer<typeof config>
type Context = ConnectionContext<Config>

const one = z.strictObject({ name: modelName })
const nothing = z.strictObject({})
const models = 'models'
/** The one at ollama.com. */
const account = 'account'
/** Its settings and what it writes down, on the machine that our agent is on. */
const server = 'server'

/** `qwen3` and `qwen3:latest` are the same one, and rights are given for one name. */
const full = (name: string): string =>
  (name.split('/').at(-1) ?? '').includes(':') ? name : `${name}:latest`

/** Minus one keeps it until somebody takes it out. */
const stayFor = (minutes: number): string | number => (minutes < 0 ? -1 : `${String(minutes)}m`)

/** Years ahead means that it was told to stay. */
const leaving = (at: string): string | null =>
  new Date(at).getUTCFullYear() > new Date().getUTCFullYear() + 5 ? null : at

async function listModels(context: Context): Promise<LanguageModel[]> {
  const [installed, running] = await Promise.all([
    ask(context, { path: '/api/tags' }, tags),
    ask(context, { path: '/api/ps' }, ps),
  ])
  return installed.models.map((model) => {
    const now = running.models.find(({ name }) => name === model.name)
    return {
      name: model.name,
      size: model.size,
      changedAt: model.modified_at,
      parameters: model.details.parameter_size,
      quantization: model.details.quantization_level,
      family: model.details.family,
      longestContext: model.details.context_length ?? null,
      abilities: model.capabilities,
      remote: model.remote_host || null,
      loaded: now
        ? {
            until: leaving(now.expires_at),
            memory: now.size,
            graphics: now.size_vram,
            context: now.context_length,
          }
        : null,
    }
  })
}

const canSee = async (context: Context, model: string): Promise<boolean> => {
  const found = (await listModels(context)).find(({ name }) => name === full(model))
  // One that is gone is told about by Ollama itself.
  return !found || found.abilities.includes('vision')
}

/** Words and numbers. Whole vocabularies stand in there as well, and nobody reads those. */
const isShort = (value: unknown): value is string | number | boolean =>
  ['string', 'number', 'boolean'].includes(typeof value) && String(value).length <= 200

/** A model runner (docs/services/ollama.md). What is not here yet stands in docs/coverage/ollama.md. */
export const ollama = connector<Config>({
  id: 'ollama',
  accounts: ['shared'],
  areas: [
    {
      id: models,
      objects: true,
      actions: [
        'model.load',
        'model.unload',
        'model.download',
        'model.copy',
        'model.create',
        'model.delete',
      ],
    },
    { id: account, objects: false, actions: ['account.signout'] },
    { id: server, objects: false, actions: ['server.change'] },
  ],
  config,
  credentials: [{ id: 'secret', secret: true, optional: true }],
  every: () => ({ watched: 10, otherwise: 60 }),
  health: async (context) => {
    const own = await ask(context, { path: '/api/version' }, version)
    if (!isOurs(context)) return own
    // It answers without its agent too, and then nobody has to hear of it.
    const beside = await askAgent(context, { path: '/status' }, agentStatus).catch(() => undefined)
    return { ...own, ...(beside && { agent: beside.version }) }
  },
  talk: {
    area: models,
    web: {
      area: account,
      search: async (context, query) => {
        const path = '/api/experimental/web_search'
        const body = { query, max_results: 5 }
        const { results } = await ask(context, { method: 'POST', path, body }, webResults)
        return results.map(({ title, url, content }) => ({ title, url, text: content }))
      },
      open: async (context, url) => {
        const path = '/api/experimental/web_fetch'
        const found = await ask(context, { method: 'POST', path, body: { url } }, webPage)
        return { title: found.title, text: found.content }
      },
    },
    object: full,
    look: async (context, model) => {
      const found = (await listModels(context)).find(({ name }) => name === full(model))
      if (!found) throw new Problem('not_found', { detail: 'no_model' })
      return { usesTools: found.abilities.includes('tools'), away: found.remote }
    },
    answer: async function* (context, { model, messages, settings, tools }) {
      const { system, parameters, think, minutes, format, truncate, shift } = settings
      const running = await ask(context, { path: '/api/ps' }, ps)
      if (!running.models.some(({ name }) => name === full(model))) yield { loading: true }
      // Otherwise it fails with words that nobody understands, or silently leaves them out.
      const hasPictures = messages.some((one) => one.role === 'user' && one.pictures)
      if (hasPictures && !(await canSee(context, model))) {
        throw new Problem('conflict', { detail: 'no_vision' })
      }
      const said = messages.map((message) => {
        const { role, text: content } = message
        if (role === 'tool') return { role, content, tool_name: message.name }
        if (role === 'user' && message.pictures) return { role, content, images: message.pictures }
        const calls = role === 'assistant' ? message.calls : undefined
        if (!calls) return { role, content }
        const tool_calls = calls.map(({ name, input }) => ({
          function: { name, arguments: input },
        }))
        return { role, content, tool_calls }
      })
      // What is undefined is not sent, and is then as the model has it.
      const body = {
        ...{ model, options: parameters, think, format, truncate, shift },
        messages: system ? [{ role: 'system', content: system }, ...said] : said,
        ...(minutes !== undefined && { keep_alive: stayFor(minutes) }),
        ...(tools && {
          tools: tools.map(({ name, description, input: parameters }) => ({
            type: 'function',
            function: { name, description, parameters },
          })),
        }),
      }
      yield* pieces(follow(context, '/api/chat', body))
    },
  },
  reads: [
    read({
      id: 'models',
      area: models,
      forModel:
        'Lists the language models: size in bytes, what each can do, and which are in memory.',
      query: nothing,
      reply: z.strictObject({ models: z.array(languageModel) }),
      run: async (context: Context) => ({ models: await listModels(context) }),
      only: (reply, sees) => ({ models: reply.models.filter(({ name }) => sees(name)) }),
    }),
    read({
      id: 'model',
      area: models,
      forModel:
        'Shows one language model: its parameters, instructions, licence and how it was built.',
      query: one,
      reply: languageModelDetails,
      object: ({ name }) => full(name),
      run: async (context: Context, { name }) => {
        const answer = { method: 'POST', path: '/api/show', body: { model: name } }
        const found = await ask(context, answer, show)
        const { parent_model: base } = found.details
        const { system, template, renderer, parser, requires, messages, thinking } = found
        return {
          ...{ name: full(name), base: base && full(base) },
          ...{ system, template, renderer, parser, requires, messages, thinking },
          licences: found.licenses,
          parameters: readParameters(found.parameters),
          abilities: found.capabilities,
          build: Object.fromEntries(
            Object.entries(found.model_info).filter(
              (entry): entry is [string, string | number | boolean] => isShort(entry[1]),
            ),
          ),
        }
      },
    }),
    read({
      id: 'suggestions',
      area: models,
      forModel: 'Lists models that could be downloaded, with the memory each of them needs.',
      query: nothing,
      reply: z.strictObject({ models: z.array(suggestedModel) }),
      // What could be downloaded is no secret.
      only: (reply) => reply,
      run: async (context: Context) => {
        const path = '/api/experimental/model-recommendations'
        const found = await ask(context, { path }, recommendations)
        return {
          models: found.recommendations.map(({ model, description, vram_bytes }) => ({
            ...{ name: model, description },
            memory: vram_bytes ?? null,
          })),
        }
      },
    }),
    read({
      ...{ id: 'try', area: models, need: 'use', slow: true },
      query: modelTry,
      reply: modelTried,
      object: ({ name }) => full(name),
      run: async (context: Context, { name, text, after, raw, length }) => {
        const post = { method: 'POST', path: '/api/generate' }
        const body = { model: name, prompt: text, suffix: after, raw, stream: false }
        const options = { num_predict: length }
        const trial = { ...body, options, logprobs: true, top_logprobs: 4 }
        const found = await ask(context, { ...post, body: trial }, generated)
        // Only shown, not asked again.
        const shown = { ...body, _debug_render_only: true }
        const prompt = raw
          ? text
          : (await ask(context, { ...post, body: shown }, rendered))._debug_info.rendered_template
        const as = ({ token, logprob }: { token: string; logprob: number }) => ({
          ...{ text: token, sure: Math.exp(logprob) },
        })
        return {
          ...{ prompt, thinking: found.thinking, text: found.response },
          words: found.logprobs.map(({ top_logprobs: top, ...one }) => ({
            ...as(one),
            others: top.filter(({ token }) => token !== one.token).map(as),
          })),
        }
      },
    }),
    read({
      ...{ id: 'compare', area: models, need: 'use', slow: true },
      query: modelCompare,
      reply: modelCompared,
      object: ({ name }) => full(name),
      run: async (context: Context, { name, texts }) => {
        const body = { model: name, input: texts }
        const answer = { method: 'POST', path: '/api/embed', body }
        const [one, two] = (await ask(context, answer, embedded)).embeddings
        return { alike: alike(one, two), numbers: one.length }
      },
    }),
    read({
      ...{ id: 'account', area: account, need: 'manage' },
      query: nothing,
      reply: cloudAccount,
      run: async (context: Context) => {
        const [{ cloud }, who] = await Promise.all([
          ask(context, { path: '/api/status' }, status),
          askAccount(context),
        ])
        return { isOff: cloud.disabled, offBy: cloud.source, account: who }
      },
    }),
    read({
      ...{ id: 'use', area: account, need: 'manage' },
      query: z.strictObject({ range: cloudRange }),
      reply: cloudUse,
      run: async (context: Context, { range }) => {
        const [spent, left] = await Promise.all([
          ask(context, { path: `/api/usage?range=${range}&group_by=model` }, usage),
          ask(context, { path: '/api/balance' }, balance),
        ])
        return useOf(spent, left)
      },
    }),
    read({
      ...{ id: 'server', area: server, need: 'manage' },
      query: nothing,
      reply: ollamaServer,
      run: async (context: Context) => ({
        // Nobody but our agent can tell.
        ours: isOurs(context) ? await askAgent(context, { path: '/ollama' }, onMachine) : null,
      }),
    }),
    read({
      ...{ id: 'log', area: server, need: 'manage' },
      query: nothing,
      reply: z.strictObject({ lines: z.array(z.string()) }),
      run: async (context: Context) => {
        mustBeOurs(context)
        return askAgent(context, { path: '/ollama/log' }, z.object({ lines: z.array(z.string()) }))
      },
    }),
  ],
  actions: [
    action({
      // Whoever is just being answered is cut off, and every model has to be loaded again.
      ...{ id: 'server.change', area: server, need: 'manage', level: 2, long: true },
      input: ollamaServerChange,
      object: () => 'server',
      run: async (context: Context, body) => {
        mustBeOurs(context)
        // It waits until Ollama answers again, or has gone back to what worked.
        await askAgent(context, { method: 'PUT', path: '/ollama', body, slow: true }, nothing)
      },
    }),
    action({
      ...{ id: 'account.signout', area: account, need: 'manage', level: 2 },
      input: nothing,
      object: () => 'ollama.com',
      run: async (context: Context) => {
        await ask(context, { method: 'POST', path: '/api/signout' }, z.unknown())
      },
    }),
    action({
      ...{ id: 'model.load', area: models, need: 'use', level: 1, long: true },
      forModel: 'Loads a model into memory, so that it answers at once.',
      // Minus one keeps it until somebody unloads it.
      input: one.extend({ minutes: z.int().min(-1).max(100_000).optional() }),
      object: ({ name }) => full(name),
      run: async (context: Context, { name, minutes }) => {
        const stay = minutes === undefined ? {} : { keep_alive: stayFor(minutes) }
        // Without a question it only loads. Its answer comes when it is ready, after minutes perhaps.
        await finished(follow(context, '/api/generate', { model: name, ...stay }))
      },
    }),
    action({
      ...{ id: 'model.unload', area: models, need: 'use', level: 1 },
      forModel: 'Takes a model out of memory, which frees that memory.',
      input: one,
      object: ({ name }) => full(name),
      run: async (context: Context, { name }) => {
        const body = { model: name, keep_alive: 0 }
        await ask(context, { method: 'POST', path: '/api/generate', body }, z.unknown())
      },
    }),
    action({
      ...{ id: 'model.download', area: models, need: 'manage', level: 1, long: true },
      forModel: 'Downloads a model from ollama.com. The name has its size after a colon.',
      input: one,
      object: ({ name }) => full(name),
      run: (context: Context, { name }, listener) =>
        report(follow(context, '/api/pull', { model: name }), listener),
    }),
    action({
      ...{ id: 'model.copy', area: models, need: 'manage', level: 1 },
      forModel: 'Copies a model to another name.',
      input: one.extend({ to: modelName }),
      object: ({ name }) => full(name),
      run: async (context: Context, { name, to }) => {
        await isFree(context, to)
        const body = { source: name, destination: to }
        await ask(context, { method: 'POST', path: '/api/copy', body }, z.unknown())
      },
    }),
    action({
      ...{ id: 'model.create', area: models, need: 'manage', level: 1, long: true },
      input: newLanguageModel.extend({ replace: z.boolean().optional() }),
      object: ({ name }) => full(name),
      check: async (context: Context, { name, replace = false }) => {
        if (!replace) await isFree(context, name)
      },
      run: async (context: Context, wish, listener) => {
        const { name, from, licence, system, template, parameters, messages } = wish
        const { renderer, parser, requires } = wish
        // What is undefined is not sent.
        const body = {
          ...{ model: name, from, license: licence, system, template, parameters, messages },
          ...{ renderer, parser, requires },
        }
        await report(follow(context, '/api/create', body), listener)
      },
    }),
    action({
      ...{ id: 'model.delete', area: models, need: 'manage', level: 2 },
      forModel: 'Deletes a model from the disk.',
      input: one,
      object: ({ name }) => full(name),
      run: async (context: Context, { name }) => {
        await ask(
          context,
          { method: 'DELETE', path: '/api/delete', body: { model: name } },
          z.unknown(),
        )
      },
    }),
  ],
})

function mustBeOurs(context: Context): void {
  if (!isOurs(context)) throw new Problem('conflict', { detail: 'no_agent' })
}

/** Waits for the end. What went wrong on the way is thrown. */
async function finished(steps: AsyncGenerator): Promise<void> {
  while (!(await steps.next()).done);
}

/** Ollama would overwrite it without a word. */
async function isFree(context: Context, name: string): Promise<void> {
  const { models: installed } = await ask(context, { path: '/api/tags' }, tags)
  if (installed.some((model) => model.name === full(name))) {
    throw new Problem('conflict', { detail: 'name_taken' })
  }
}

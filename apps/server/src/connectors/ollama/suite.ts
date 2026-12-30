import {
  modelParameters,
  type Chat,
  type ChatMessage,
  type LanguageModel,
  type LanguageModelDetails,
  type ModelTried,
  type Task,
  type TaskDetails,
} from '@let-there-be/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { saveCredentials } from '../../core/credentials.ts'
import {
  addConnection,
  setUpOwner,
  startTestServer,
  type Browser,
  type TestServer,
} from '../../testing/server.ts'

/**
 * What our side expects of an Ollama, through our own API. Runs against the fake with every check,
 * and against a real one by hand, so that both stay the same. It must hold `qwen3:0.6b`.
 */
export function speaksWithOllama(
  open: () => Promise<{
    address: URL
    close: () => Promise<void>
    /** Of our agent, if it stands before it. */
    secret?: string
    fingerprint?: string
  }>,
  title = 'Ollama',
): void {
  describe(title, () => {
    let server: TestServer
    let owner: Browser
    let close: () => Promise<void>
    const own = 'let-there-be-test:latest'

    beforeAll(async () => {
      const ollama = await open()
      close = ollama.close
      server = await startTestServer()
      owner = (await setUpOwner(server)).browser
      server.tasks.start()
      const { address, fingerprint = null, secret } = ollama
      addConnection(server, {
        ...{ id: 'ollama', connector: 'ollama', address: address.href, fingerprint },
      })
      if (secret) saveCredentials(server.core, { connectionId: 'ollama', userId: null }, { secret })
    })
    afterAll(async () => {
      for (const name of [own, 'let-there-be-copy:latest']) {
        if ((await models()).some((model) => model.name === name)) await remove(name)
      }
      await server.close()
      await close()
    })

    const get = (path: string) => owner.get(`/api/apps/ollama/reads/${path}`)
    const run = (action: string, body: object) =>
      owner.post(`/api/apps/ollama/actions/${action}`, body)
    const models = async () => ((await get('models')).body as { models: LanguageModel[] }).models
    const find = async (name: string) => (await models()).find((model) => model.name === name)
    const remove = async (name: string) => {
      const deed = { action: 'ollama.model.delete', object: `ollama/${name}` }
      const { body } = await owner.post('/api/confirmations', deed)
      const headers = { 'x-confirmation': (body as { token: string }).token }
      owner.headers = headers
      const answer = await run('model.delete', { name })
      owner.headers = {}
      return answer
    }
    /** Waits until a long one is over. */
    const finished = async (action: string, body: object): Promise<TaskDetails> => {
      const answer = await run(action, body)
      expect(answer.status).toBe(200)
      const { task } = answer.body as { task: string }
      const states: Task['state'][] = ['done', 'failed', 'undone']
      return vi.waitFor(
        async () => {
          const found = (await owner.get(`/api/tasks/${task}`)).body as TaskDetails
          if (!states.includes(found.state)) throw new Error(found.state)
          return found
        },
        { timeout: 25_000, interval: 50 },
      )
    }

    it('lists its models with what they can do', async () => {
      expect(await find('qwen3:0.6b')).toMatchObject({
        ...{ parameters: '751.63M', quantization: 'Q4_K_M', family: 'qwen3', remote: null },
        ...{ longestContext: 40960, abilities: ['completion', 'tools', 'thinking'] },
      })
    })

    it('shows everything about one', async () => {
      const { body, status } = await get('model?name=qwen3:0.6b')
      expect(status).toBe(200)
      const found = body as LanguageModelDetails
      expect(found.parameters).toEqual({
        ...{ repeat_penalty: 1, top_k: 20, top_p: 0.95, temperature: 0.6 },
        stop: ['<|im_start|>', '<|im_end|>'],
      })
      expect(found.thinking).toEqual({ values: [false, true], default: true })
      expect(found.licences[0]).toContain('Apache License')
      expect(found.template).toContain('.Messages')
      expect(found.build['general.architecture']).toBe('qwen3')
      // Lists of a hundred thousand words stay where they are.
      expect(JSON.stringify(found.build).length).toBeLessThan(5000)
    })

    it('says that there is no such model', async () => {
      expect((await get('model?name=nothing')).body).toMatchObject({ code: 'not_found' })
      const { state, problem } = await finished('model.download', { name: 'nope-nothing' })
      expect(state).not.toBe('done')
      expect(problem).toMatchObject({ code: 'not_found', detail: 'no_model' })
    })

    it('talks, thinks first, and says how it went', async () => {
      const begin = (body: object) => owner.post('/api/apps/ollama/chats', body)
      const over = async (id: string): Promise<ChatMessage[]> =>
        vi.waitFor(
          async () => {
            const { isWriting, messages } = (await owner.get(`/api/chats/${id}`)).body as Chat
            if (isWriting) throw new Error('still writing')
            return messages
          },
          { timeout: 25_000, interval: 50 },
        )
      const model = 'qwen3:0.6b'
      const settings = {
        ...{ system: 'Answer with one word.', minutes: 5, truncate: true, shift: false },
        parameters: { seed: 1, temperature: 0, num_ctx: 2048 },
      }
      const first = await begin({ model, text: 'Name a colour.', settings })
      expect(first.status).toBe(200)
      const { id } = first.body as { id: string }
      const [, answer] = await over(id)
      expect(answer).toMatchObject({ state: 'done', problem: null, model })
      expect(answer?.thinking).not.toBe('')
      expect(answer?.text).not.toBe('')
      expect(answer?.facts?.tokens).toBeGreaterThan(1)
      expect(answer?.facts?.writingMs).toBeGreaterThan(1)
      expect(answer?.facts?.isCut).toBe(false)
      expect((await find(model))?.loaded?.context).toBe(2048)

      const parameters = { num_predict: 3 }
      const brief = await begin({
        model,
        text: 'Count to ten.',
        settings: { think: false, parameters },
      })
      const cut = (await over((brief.body as { id: string }).id))[1]
      expect(cut).toMatchObject({ state: 'done', thinking: '', facts: { isCut: true } })

      const lost = await begin({ model: 'nothing', text: 'Hello?' })
      expect((await over((lost.body as { id: string }).id))[1]).toMatchObject({
        ...{ state: 'failed', text: '', problem: { code: 'not_found', detail: 'no_model' } },
      })
    }, 60_000)

    it('helps with tools, and knows which models can', async () => {
      const model = 'qwen3:0.6b'
      const text = 'Use the tool list_apps, then name the apps.'
      const trial = { app: 'ollama', model, context: 8192, think: null, text }
      const { status, body } = await owner.post('/api/helper/trials', trial)
      expect(status, JSON.stringify(body)).toBe(200)
      const { id } = body as { id: string }
      const chat = await vi.waitFor(
        async () => {
          const found = (await owner.get(`/api/chats/${id}`)).body as Chat
          if (found.isWriting) throw new Error('still writing')
          return found
        },
        { timeout: 55_000, interval: 100 },
      )
      expect(chat.messages[1]).toMatchObject({ state: 'done', problem: null })
      expect(chat.messages[1]?.steps).toContainEqual(
        expect.objectContaining({ tool: 'list_apps', state: 'done' }),
      )
      // The name it only knows from the tool.
      expect(chat.messages[1]?.text).toMatch(/ollama/i)
      expect(await owner.post('/api/helper/trials', { ...trial, model: 'nothing' })).toMatchObject({
        body: { code: 'not_found', detail: 'no_model' },
      })
    }, 60_000)

    it('says of a model that it cannot see, instead of answering without looking', async () => {
      const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'
      const upload = await owner.send('/api/me/uploads?kind=chat', Buffer.from(drawing))
      const pictures = [(upload.body as { id: string }).id]
      const asked = { model: 'qwen3:0.6b', text: 'What is this?', pictures }
      const { body } = await owner.post('/api/apps/ollama/chats', asked)
      const { id } = body as { id: string }
      const problem = await vi.waitFor(async () => {
        const found = (await owner.get(`/api/chats/${id}`)).body as Chat
        if (found.isWriting) throw new Error('still writing')
        return found.messages[1]?.problem
      })
      expect(problem).toEqual({ code: 'conflict', detail: 'no_vision' })
    })

    it('tries a model: what it writes, how sure it was, and what it really gets', async () => {
      const wish = { name: 'qwen3:0.6b', text: 'The capital of France is', length: 3 }
      const { body } = await owner.post('/api/apps/ollama/reads/try', { ...wish, raw: true })
      const tried = body as ModelTried
      expect(tried.prompt).toBe(wish.text)
      expect(tried.words).toHaveLength(3)
      expect(tried.words.map(({ text }) => text).join('')).toBe(tried.text)
      for (const { sure, others } of tried.words) {
        expect(sure).toBeGreaterThan(0)
        expect(sure).toBeLessThanOrEqual(1)
        expect(others.length).toBeGreaterThan(0)
      }
      const asked = await owner.post('/api/apps/ollama/reads/try', { ...wish, raw: false })
      expect((asked.body as ModelTried).prompt).toMatch(/^<\|im_start\|>user\nThe capital/)
      const gap = await owner.post('/api/apps/ollama/reads/try', {
        ...wish,
        raw: false,
        after: 'x',
      })
      expect(gap.body).toMatchObject({ code: 'refused' })
    }, 60_000)

    it('says that nobody is signed in at ollama.com, and where to do it', async () => {
      const { status, body } = await get('account')
      expect(status, JSON.stringify(body)).toBe(200)
      expect(body).toEqual({
        ...{ isOff: false, offBy: 'nobody' },
        account: {
          state: 'out',
          signIn: expect.stringMatching(/^https:\/\/ollama\.com\/connect\?/) as string,
        },
      })
      expect((await get('use?range=7d')).body).toEqual({
        ...{ code: 'conflict', detail: 'no_account' },
      })
    })

    it('suggests models', async () => {
      const { body } = await get('suggestions')
      const { models: found } = body as { models: { name: string; memory: number | null }[] }
      expect(found.length).toBeGreaterThan(2)
      expect(found.some(({ memory }) => (memory ?? 0) > 1e9)).toBe(true)
    })

    it('loads a model, and lets it go again', async () => {
      const name = 'qwen3:0.6b'
      expect((await finished('model.load', { name, minutes: 10 })).state).toBe('done')
      const { loaded } = (await find(name)) ?? {}
      expect(loaded?.memory).toBeGreaterThan(1e8)
      const left = Date.parse(loaded?.until ?? '') - Date.now()
      expect(left).toBeGreaterThan(8 * 60_000)
      expect(left).toBeLessThan(11 * 60_000)
      // Until somebody says otherwise.
      await finished('model.load', { name, minutes: -1 })
      expect((await find(name))?.loaded?.until).toBeNull()
      expect((await run('model.unload', { name })).status).toBe(200)
      await vi.waitFor(async () => {
        expect((await find(name))?.loaded).toBeNull()
      })
    })

    it('downloads a model as a task that says how far it is', async () => {
      const { progress, ...task } = await finished('model.download', { name: 'qwen3:0.6b' })
      expect(task).toMatchObject({
        ...{ state: 'done', kind: 'ollama.model.download', app: 'ollama', thing: 'qwen3:0.6b' },
        canUndo: false,
      })
      expect(progress?.done).toBe(progress?.total)
      expect(progress?.total).toBeGreaterThan(5e8)
      const lines = task.log.map(({ text }) => text)
      expect(lines).toContain('pulling 7f4030143c1c')
      // Not one line per megabyte.
      expect(new Set(lines).size).toBe(lines.length)
    })

    it('makes a model of one’s own, and does not overwrite one by accident', async () => {
      const wish = {
        ...{ name: 'let-there-be-test', from: 'qwen3:0.6b', system: 'Answer in one word.' },
        parameters: { temperature: 0.2, num_ctx: 2048, stop: ['END', 'STOP'] },
        messages: [
          { role: 'user', content: 'hi' },
          { role: 'assistant', content: 'Hi' },
        ],
      }
      expect((await finished('model.create', wish)).state).toBe('done')
      const found = (await get(`model?name=${own}`)).body as LanguageModelDetails
      expect(found).toMatchObject({
        ...{ name: own, base: 'qwen3:0.6b', system: wish.system, messages: wish.messages },
        parameters: { ...wish.parameters, top_k: 20 },
      })
      // At once, and not after a task has begun.
      expect((await run('model.create', wish)).body).toMatchObject({ code: 'conflict' })
      const again = { ...wish, replace: true, system: 'Answer in two words.' }
      expect((await finished('model.create', again)).state).toBe('done')
      const changed = (await get(`model?name=${own}`)).body as LanguageModelDetails
      expect(changed.system).toBe(again.system)
    })

    it('keeps every parameter there is', async () => {
      const parameters = {
        ...{ temperature: 0.3, num_ctx: 4096, num_predict: 200, stop: ['<|im_end|>', '\n\nUser:'] },
        ...{ seed: 7, top_k: 30, top_p: 0.8, min_p: 0.05, repeat_penalty: 1.1, repeat_last_n: 32 },
        ...{ presence_penalty: 0.5, frequency_penalty: -0.5, num_keep: 8, num_gpu: 0, main_gpu: 0 },
        ...{ num_thread: 2, num_batch: 256, use_mmap: false, draft_num_predict: 2 },
      }
      expect(Object.keys(parameters).sort()).toEqual(Object.keys(modelParameters.shape).sort())
      const wish = { name: 'let-there-be-test', from: 'qwen3:0.6b', replace: true, parameters }
      expect((await finished('model.create', wish)).state).toBe('done')
      const found = (await get(`model?name=${own}`)).body as LanguageModelDetails
      expect(found.parameters).toEqual(parameters)
      // It also runs with them.
      expect((await finished('model.load', { name: own, minutes: 1 })).state).toBe('done')
      expect((await find(own))?.loaded?.context).toBe(4096)
      await run('model.unload', { name: own })
    })

    it('refuses values before Ollama takes them without a word', async () => {
      const wish = { name: 'let-there-be-hot', from: 'qwen3:0.6b' }
      for (const parameters of [{ temperature: 'hot' }, { top_p: 2 }, { typical_p: 0.5 }]) {
        const { status, body } = await run('model.create', { ...wish, parameters })
        expect(status).toBe(400)
        expect(body).toMatchObject({ code: 'invalid' })
      }
      expect((await run('model.download', { name: 'a b' })).status).toBe(400)
    })

    it('copies a model, and deletes it after a confirmation', async () => {
      const [name, to] = ['qwen3:0.6b', 'let-there-be-copy:latest']
      expect((await run('model.copy', { name, to: 'let-there-be-copy' })).status).toBe(200)
      expect((await run('model.copy', { name, to })).body).toMatchObject({
        ...{ code: 'conflict', detail: 'name_taken' },
      })
      expect((await run('model.delete', { name: to })).body).toMatchObject({
        detail: 'unconfirmed',
      })
      expect(await find(to)).toBeDefined()
      expect((await remove(to)).status).toBe(200)
      expect(await find(to)).toBeUndefined()
    })
  })
}

import type {
  AppSettings,
  CloudAccount,
  CloudUse,
  OllamaServer,
  TaskDetails,
} from '@let-there-be/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startOllama, type FakeOllama } from '../../../../../fakes/ollama/index.ts'
import { saveCredentials } from '../../core/credentials.ts'
import {
  addConnection,
  addPerson,
  setUpOwner,
  signIn,
  startTestServer,
  type Browser,
  type TestServer,
} from '../../testing/server.ts'
import { speaksWithOllama } from './suite.ts'

speaksWithOllama(() => startOllama())
const secret = 'the-secret-of-the-agent'
speaksWithOllama(
  async () => ({ ...(await startOllama({ secret })), secret }),
  'An Ollama that our agent looks after',
)

describe('the settings of its server', () => {
  let ollama: FakeOllama
  let server: TestServer
  let owner: Browser
  const begin = async (key?: string) => {
    ollama = await startOllama(key ? { secret: key } : {})
    server = await startTestServer()
    server.tasks.start()
    owner = (await setUpOwner(server)).browser
    addConnection(server, { id: 'ai', connector: 'ollama', address: ollama.address.href })
    if (key) saveCredentials(server.core, { connectionId: 'ai', userId: null }, { secret: key })
  }
  afterEach(async () => {
    await server.close()
    await ollama.close()
  })
  const read = async () => (await owner.get('/api/apps/ai/reads/server')).body as OllamaServer
  const change = async (input: object) => {
    const deed = { action: 'ollama.server.change', object: 'ai/server' }
    const { body } = await owner.confirmed(
      deed,
      'POST',
      '/api/apps/ai/actions/server.change',
      input,
    )
    const { task } = body as { task: string }
    return vi.waitFor(async () => {
      const found = (await owner.get(`/api/tasks/${task}`)).body as TaskDetails
      if (found.state === 'running') throw new Error('still running')
      return found
    })
  }

  it('are changed through our agent, and stay as they are if Ollama does not start', async () => {
    await begin(secret)
    const { ours } = await read()
    expect(ours).toMatchObject({ digest: '', settings: { OLLAMA_HOST: '127.0.0.1:11434' } })
    const settings = { ...ours?.settings, OLLAMA_KEEP_ALIVE: '30m' }
    expect(await change({ digest: '', settings })).toMatchObject({ state: 'done' })
    const now = (await read()).ours
    expect(now?.settings).toEqual(settings)
    const wrong = { digest: now?.digest, settings: { OLLAMA_MODELS: '/nowhere' } }
    expect(await change(wrong)).toMatchObject({
      problem: { code: 'refused', detail: 'Ollama does not start with this' },
    })
    expect((await read()).ours?.settings).toEqual(settings)
    // Somebody else was quicker.
    expect(await change({ digest: '', settings })).toMatchObject({
      problem: { code: 'conflict', detail: 'file_changed' },
    })
    expect((await owner.get('/api/apps/ai/reads/log')).body).toMatchObject({
      lines: [expect.stringContaining('Listening')],
    })
    const { body } = await owner.get('/api/apps/ai/settings')
    expect((body as AppSettings).credentials).toMatchObject([{ field: 'secret', secret: true }])
  })

  it('are unknown for one that somebody runs themselves, and nobody asks for a key', async () => {
    await begin()
    expect(await read()).toEqual({ ours: null })
    expect((await owner.get('/api/apps/ai/reads/log')).body).toMatchObject({ detail: 'no_agent' })
    const { body } = await owner.get('/api/apps/ai/settings')
    expect((body as AppSettings).credentials).toEqual([])
  })
})

/** Needs somebody's account, so a real one has not answered this yet (docs/coverage/ollama.md). */
describe('an Ollama that is signed in at ollama.com', () => {
  let ollama: FakeOllama
  let server: TestServer
  let owner: Browser
  beforeEach(async () => {
    ollama = await startOllama()
    ollama.account = 'in'
    server = await startTestServer()
    owner = (await setUpOwner(server)).browser
    addConnection(server, { id: 'ai', connector: 'ollama', address: ollama.address.href })
  })
  afterEach(async () => {
    await server.close()
    await ollama.close()
  })
  const account = async () =>
    ((await owner.get('/api/apps/ai/reads/account')).body as CloudAccount).account

  it('says who it is, what is left and what was used', async () => {
    expect(await account()).toEqual({
      ...{ state: 'in', name: 'marco', email: 'marco@example.org', plan: 'pro' },
    })
    const { body } = await owner.get('/api/apps/ai/reads/use?range=7d')
    const { steps, ...use } = body as CloudUse
    const total = { requests: 16, value: 1, read: 32000, written: 6000 }
    expect(use).toEqual({
      included: { kind: 'credits', left: 12.5, of: 20, until: '2027-01-01T00:00:00Z' },
      bought: 5,
      total,
      models: [{ name: 'gemma4:31b', ...total }],
    })
    expect(steps).toHaveLength(8)
    expect(steps[1]).toMatchObject({ requests: 0, value: null })
  })

  it('is signed out only after a confirmation', async () => {
    const out = '/api/apps/ai/actions/account.signout'
    expect((await owner.post(out, {})).body).toEqual({
      ...{ code: 'forbidden', detail: 'unconfirmed' },
    })
    const deed = { action: 'ollama.account.signout', object: 'ai/ollama.com' }
    const { body } = await owner.post('/api/confirmations', deed)
    owner.headers = { 'x-confirmation': (body as { token: string }).token }
    expect((await owner.post(out, {})).status).toBe(200)
    expect(await account()).toMatchObject({ state: 'out' })
  })

  it('does not take a missing connection for signed out', async () => {
    ollama.account = 'unknown'
    expect(await account()).toEqual({ state: 'unknown' })
  })

  it('shows the account only to whoever looks after the app', async () => {
    const id = await addPerson(server)
    const allow = (action: string) =>
      owner.post('/api/grants', {
        ...{ userId: id, app: 'ai', area: null, action, object: null, effect: 'allow' },
      })
    const anna = server.browser()
    await signIn(anna)
    await allow('use')
    expect((await anna.get('/api/apps/ai/reads/models')).status).toBe(200)
    expect((await anna.get('/api/apps/ai/reads/account')).body).toEqual({ code: 'forbidden' })
  })
})

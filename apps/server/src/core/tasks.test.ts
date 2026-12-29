import type { TaskDetails } from '@let-there-be/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { taskLog, tasks as table } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import { setUpOwner, startTestServer, type Browser, type TestServer } from '../testing/server.ts'
import { Tasks, type Step, type StepContext, type TaskKind } from './tasks.ts'

const input = z.strictObject({ name: z.string() })
type Input = z.infer<typeof input>

/** What the steps did, in this order. */
let done: string[]
/** What a step does besides writing that down. */
let does: Record<string, (context: StepContext<Input>) => unknown>

const step = (id: string): Step<Input> => ({
  id,
  run: async (context) => {
    done.push(id)
    return (await does[id]?.(context)) ?? `${id} of ${context.input.name}`
  },
  undo: async (context) => {
    done.push(`undo ${id}`)
    await does[`undo ${id}`]?.(context)
  },
})
const build: TaskKind<Input> = {
  ...{ id: 'build', input, thing: ({ name }) => name, lock: ({ name }) => name },
  steps: ['one', 'two', 'three'].map(step),
}

let server: TestServer
let owner: Browser

beforeEach(async () => {
  done = []
  does = {}
  server = await startTestServer({ taskKinds: [build] })
  owner = (await setUpOwner(server)).browser
})
afterEach(() => server.close())

const read = async (id: string) => (await owner.get(`/api/tasks/${id}`)).body as TaskDetails
const until = (id: string, state: TaskDetails['state']) =>
  vi.waitFor(async () => {
    const task = await read(id)
    expect(task.state).toBe(state)
    return task
  })
/** Hangs until its signal ends, as a download would. */
const hang = ({ signal }: StepContext<Input>) =>
  new Promise((_, failed) => {
    signal.addEventListener('abort', () => {
      failed(new Error('aborted'))
    })
  })
const openAlerts = async () =>
  ((await owner.get('/api/alerts')).body as { open: { kind: string; thing: string }[] }).open

describe('a task', () => {
  it('does one step after the other and hands on what they give back', async () => {
    let seen: unknown
    does.three = ({ results }) => {
      seen = results
    }
    const id = server.tasks.begin(build, { name: 'photos' }, null)
    const task = await until(id, 'done')
    expect(done).toEqual(['one', 'two', 'three'])
    expect(seen).toMatchObject({ one: 'one of photos', two: 'two of photos' })
    expect(task).toMatchObject({ kind: 'build', thing: 'photos', problem: null, canUndo: true })
    expect(task.steps.map(({ state }) => state)).toEqual(['done', 'done', 'done'])
  })

  it('says where it failed, raises an alert, and goes on from there', async () => {
    does.two = () => {
      throw new Problem('unreachable', { detail: 'no route' })
    }
    const id = server.tasks.begin(build, { name: 'photos' }, null)
    const failed = await until(id, 'failed')
    expect(failed.problem).toEqual({ code: 'unreachable', detail: 'no route', undoing: false })
    expect(failed.steps.map(({ state }) => state)).toEqual(['done', 'failed', 'waiting'])
    expect(await openAlerts()).toMatchObject([{ kind: 'task_failed', thing: 'photos' }])

    does = {}
    expect((await owner.post(`/api/tasks/${id}/repeat`)).status).toBe(200)
    await until(id, 'done')
    expect(done).toEqual(['one', 'two', 'two', 'three'])
    expect(await openAlerts()).toEqual([])
    expect((await owner.post(`/api/tasks/${id}/repeat`)).status).toBe(409)
  })

  const takeBack = (id: string) =>
    owner.confirmed({ action: 'task.undo', object: id }, 'DELETE', `/api/tasks/${id}`)

  it('is taken back in the opposite order, also what was only half done', async () => {
    does.two = () => {
      throw new Error('broken')
    }
    const id = server.tasks.begin(build, { name: 'photos' }, null)
    expect((await until(id, 'failed')).problem?.code).toBe('internal')
    expect((await takeBack(id)).status).toBe(200)
    const task = await until(id, 'undone')
    expect(done).toEqual(['one', 'two', 'undo two', 'undo one'])
    expect(task.steps.map(({ state }) => state)).toEqual(['undone', 'undone', 'waiting'])
    expect((await takeBack(id)).status).toBe(409)
  })

  it('stops what it is doing when somebody takes it back', async () => {
    does.two = hang
    const id = server.tasks.begin(build, { name: 'photos' }, null)
    await vi.waitFor(() => {
      expect(done).toContain('two')
    })
    await takeBack(id)
    await until(id, 'undone')
    expect(done).toEqual(['one', 'two', 'undo two', 'undo one'])
    expect(await openAlerts()).toEqual([])
  })

  it('goes on undoing after a failure while undoing', async () => {
    does['undo one'] = () => {
      throw new Problem('timeout')
    }
    const id = server.tasks.begin(build, { name: 'photos' }, null)
    await until(id, 'done')
    await takeBack(id)
    expect((await until(id, 'failed')).problem).toMatchObject({ code: 'timeout', undoing: true })
    does = {}
    await owner.post(`/api/tasks/${id}/repeat`)
    await until(id, 'undone')
    expect(done.slice(3)).toEqual(['undo three', 'undo two', 'undo one', 'undo one'])
  })

  it.each(['one', 'two', 'three', 'undo two'])(
    'survives a stop of the server during "%s"',
    async (where) => {
      does[where] = hang
      const id = server.tasks.begin(build, { name: 'photos' }, null)
      const undoing = where.startsWith('undo')
      if (undoing) {
        await until(id, 'done')
        await takeBack(id)
      }
      await vi.waitFor(() => {
        expect(done).toContain(where)
      })
      await server.tasks.stop()
      const [row] = server.core.db.select().from(table).all()
      expect(row).toMatchObject({ state: undoing ? 'undoing' : 'running', problem: null })

      does = {}
      const next = new Tasks(server.core, [build])
      next.start()
      const end = undoing ? 'undone' : 'done'
      await vi.waitFor(() => {
        expect(server.core.db.select().from(table).all()[0]?.state).toBe(end)
      })
      // Begun again, nothing else done twice.
      expect(done.filter((one) => one === where)).toHaveLength(2)
      expect(new Set(done).size).toBe(done.length - 1)
      await next.stop()
    },
  )

  it('gives up on a step that brings the server down again and again', async () => {
    does.one = hang
    server.tasks.begin(build, { name: 'photos' }, null)
    await vi.waitFor(() => {
      expect(done).toHaveLength(1)
    })
    await server.tasks.stop()
    for (let turn = 2; turn <= 5; turn += 1) {
      const next = new Tasks(server.core, [build])
      next.start()
      await vi.waitFor(() => {
        expect(done).toHaveLength(turn)
      })
      await next.stop()
    }
    const last = new Tasks(server.core, [build])
    last.start()
    await vi.waitFor(() => {
      expect(server.core.db.select().from(table).all()[0]).toMatchObject({
        state: 'failed',
        problem: { detail: 'interrupted' },
      })
    })
    expect(done).toHaveLength(5)
  })

  it('waits for another one with the same lock, and only for that', async () => {
    does.one = (context) => (context.input.name === 'photos' ? hang(context) : undefined)
    const first = server.tasks.begin(build, { name: 'photos' }, null)
    const second = server.tasks.begin(build, { name: 'photos' }, null)
    const other = server.tasks.begin(build, { name: 'films' }, null)
    await until(other, 'done')
    expect((await read(first)).state).toBe('running')
    expect((await read(second)).state).toBe('waiting')
    await takeBack(first)
    await until(first, 'undone')
    expect((await until(second, 'running')).state).toBe('running')
  })

  it('keeps a log without credentials, and not without end', async () => {
    const secret = 'a-password-of-a-service'
    server.core.vault.seal(secret, 'somewhere')
    does.one = ({ say }) => {
      for (let line = 0; line < 3000; line += 1) say(`line ${String(line)} with ${secret}`)
    }
    const id = server.tasks.begin(build, { name: 'photos' }, null)
    const { log } = await until(id, 'done')
    expect(log.at(-1)).toMatchObject({ step: 'one' })
    expect(log.at(-1)?.text).toMatch(/^line 2999 with /)
    expect(JSON.stringify(log)).not.toContain(secret)
    expect(server.core.db.select().from(taskLog).all().length).toBeLessThan(2600)
  })
})

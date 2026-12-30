import type { ActivityEntry } from '@let-there-be/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { action, connector, read } from '../connectors/contract.ts'
import { listen } from '../core/events.ts'
import { grants } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import {
  addConnection,
  addPerson,
  setUpOwner,
  signIn,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

/** What was really done, in order. Nothing may land here past the door. */
let done: string[] = []
/** Holds a long one up, until a test lets it go. */
let gate = Promise.withResolvers<undefined>()
const config = z.strictObject({})
const input = z.strictObject({ lamp: z.string().min(1).max(50) })
const object = ({ lamp }: z.infer<typeof input>) => lamp
const doing =
  (id: string) =>
  (_context: unknown, { lamp }: z.infer<typeof input>) => {
    if (lamp === 'broken') throw new Problem('refused', { detail: 'the bulb is loose' })
    done.push(`${id} ${lamp}`)
    return Promise.resolve()
  }
const lamps = connector<z.infer<typeof config>>({
  id: 'lamps',
  accounts: ['shared'],
  areas: [{ id: 'lamp', objects: true, actions: ['on', 'dim', 'wire', 'sell', 'smash', 'paint'] }],
  config,
  every: () => ({ watched: 10, otherwise: 60 }),
  health: () => Promise.resolve({ version: '1.2.3' }),
  reads: [
    read({
      ...{ id: 'lamps', area: 'lamp', query: z.strictObject({ room: z.string().optional() }) },
      reply: z.strictObject({ lamps: z.array(z.string()) }),
      run: () => Promise.resolve({ lamps: ['kitchen', 'attic'] }),
      only: (reply, sees) => ({ lamps: reply.lamps.filter(sees) }),
    }),
    read({
      ...{ id: 'lamp', area: 'lamp', query: input, object },
      reply: z.strictObject({ on: z.boolean() }),
      run: () => Promise.resolve({ on: true }),
    }),
    read({
      ...{ id: 'odd', area: 'lamp', query: z.strictObject({}) },
      reply: z.strictObject({ lamps: z.array(z.string()) }),
      only: (reply) => reply,
      run: () => Promise.resolve({ lamps: [], secret: 'x' } as { lamps: string[] }),
    }),
  ],
  actions: [
    action({ id: 'on', area: 'lamp', need: 'use', level: 1, input, object, run: doing('on') }),
    action({
      id: 'sell',
      area: 'lamp',
      need: 'manage',
      level: 2,
      input,
      object,
      run: doing('sell'),
    }),
    action({
      ...{ id: 'paint', area: 'lamp', need: 'manage', level: 1, long: true, input, object },
      check: (_context, { lamp }) => {
        if (lamp === 'painted') throw new Problem('conflict')
        return Promise.resolve()
      },
      takes: async (_context, { lamp }, { size, stream }) => {
        let got = 0
        for await (const part of stream) got += (part as Buffer).length
        done.push(`paint ${lamp} ${String(got)} of ${String(size)}`)
        return lamp === 'broken' ? 'peeling' : 'drying'
      },
      follow: (_context, begun) => {
        done.push(begun)
        if (begun === 'peeling') throw new Problem('refused')
        return Promise.resolve()
      },
      run: doing('paint without a picture'),
    }),
    action({
      ...{ id: 'smash', area: 'lamp', need: 'manage', level: 3 },
      ...{ input, object, run: doing('smash') },
    }),
    action({
      ...{ id: 'wire', area: 'lamp', need: 'manage', level: 1, long: true, input, object },
      run: async (context, wish, { say, measure }) => {
        say('pulling the cable')
        measure({ done: 5, total: 20 })
        if (wish.lamp === 'far') await gate.promise
        context.signal.throwIfAborted()
        await doing('wire')(context, wish)
      },
    }),
  ],
})

let server: TestServer
let owner: Browser
beforeEach(async () => {
  done = []
  gate = Promise.withResolvers()
  server = await startTestServer({ connectors: [lamps] })
  owner = (await setUpOwner(server)).browser
  addConnection(server, { id: 'house', connector: 'lamps' })
})
afterEach(() => server.close())

const at = '/api/apps/house'
const run = (browser: Browser, id: string, lamp = 'kitchen') =>
  browser.post(`${at}/actions/${id}`, { lamp })
const confirmed = (browser: Browser, id: string, lamp = 'kitchen', typed = '') =>
  browser.confirmed(
    { action: `lamps.${id}`, object: `house/${lamp}`, typed },
    ...(['POST', `${at}/actions/${id}`, { lamp }] as const),
  )

/** Somebody who may do exactly this. */
async function person(...rights: { action: string; area?: string; object?: string }[]) {
  const id = await addPerson(server)
  for (const right of rights) {
    const { status } = await owner.post('/api/grants', {
      ...{ app: 'house', effect: 'allow', userId: id, ...right },
    })
    expect(status).toBe(200)
  }
  const browser = server.browser()
  await signIn(browser)
  return browser
}
const entries = async () =>
  ((await owner.get('/api/activity?app=house')).body as { entries: ActivityEntry[] }).entries

describe('SECURITY 4: the one door to an app', () => {
  it('shows and does only what the rights say', async () => {
    const stranger = await person()
    expect((await run(stranger, 'on')).body).toEqual({ code: 'not_found' })
    expect((await stranger.get(`${at}/reads/lamps`)).body).toEqual({ code: 'not_found' })
    expect(done).toEqual([])
  })

  it('tells seeing, using and managing apart', async () => {
    const guest = await person({ action: 'see' })
    expect((await guest.get(`${at}/reads/lamps`)).status).toBe(200)
    expect((await run(guest, 'on')).body).toEqual({ code: 'forbidden' })
    expect(done).toEqual([])
  })

  it('lets somebody who may use it do that and no more', async () => {
    const member = await person({ action: 'use' })
    expect((await run(member, 'on')).status).toBe(200)
    expect((await run(member, 'wire')).body).toEqual({ code: 'forbidden' })
    // Not even a dialog to begin with.
    expect((await confirmed(member, 'sell')).body).toEqual({ code: 'forbidden' })
    expect(done).toEqual(['on kitchen'])
  })

  it('shows one single thing to whoever has a right for that one', async () => {
    const member = await person({ area: 'lamp', object: 'attic', action: 'use' })
    expect((await member.get(`${at}/reads/lamps`)).body).toEqual({ lamps: ['attic'] })
    expect((await member.get(`${at}/reads/lamp?lamp=attic`)).status).toBe(200)
    // The same answer as for one that is not there.
    expect((await member.get(`${at}/reads/lamp?lamp=kitchen`)).body).toEqual({ code: 'not_found' })
    expect((await run(member, 'on', 'attic')).status).toBe(200)
    expect((await run(member, 'on', 'kitchen')).body).toEqual({ code: 'forbidden' })
    expect(done).toEqual(['on attic'])
  })

  it('knows only what the connector has, and only good input', async () => {
    expect((await run(owner, 'explode')).body).toEqual({ code: 'not_found' })
    expect((await owner.get(`${at}/reads/nothing`)).body).toEqual({ code: 'not_found' })
    expect((await owner.post(`${at}/actions/on`, { lamp: '' })).body).toEqual({
      ...{ code: 'invalid', detail: 'lamp' },
    })
    expect((await owner.post(`${at}/actions/on`, { lamp: 'a', more: 1 })).status).toBe(400)
    expect((await owner.get(`${at}/reads/lamps?floor=1`)).status).toBe(400)
    expect(done).toEqual([])
  })

  it('gives out nothing that a read did not promise', async () => {
    const { status, body } = await owner.get(`${at}/reads/odd`)
    expect(status).toBe(500)
    expect(JSON.stringify(body)).not.toContain('secret')
  })
})

describe('a connector', () => {
  it('does not start when a read forgets to say whom it shows what', () => {
    const reply = z.strictObject({})
    const forgetful = read({
      ...{ id: 'all', area: 'lamp', query: z.strictObject({}), reply },
      run: () => Promise.resolve({}),
    })
    expect(() =>
      connector({
        ...{ id: 'open', accounts: ['shared'], config, reads: [forgetful] },
        areas: [{ id: 'lamp', objects: true, actions: [] }],
        every: () => ({ watched: 10, otherwise: 60 }),
        health: () => Promise.resolve(undefined),
      }),
    ).toThrow('all does not say whom it shows what')
  })
})

describe('SECURITY 7: levels of an app’s actions', () => {
  it('level 2 needs a confirmation of exactly this, once', async () => {
    const unconfirmed = { code: 'forbidden', detail: 'unconfirmed' }
    expect((await run(owner, 'sell')).body).toEqual(unconfirmed)
    const deed = { action: 'lamps.sell', object: 'house/kitchen' }
    const { body } = await owner.post('/api/confirmations', deed)
    owner.headers = { 'x-confirmation': (body as { token: string }).token }
    expect((await run(owner, 'sell', 'attic')).body).toEqual(unconfirmed)
    // Used up by the wrong one.
    expect((await run(owner, 'sell')).body).toEqual(unconfirmed)
    owner.headers = {}
    expect(done).toEqual([])
    expect((await confirmed(owner, 'sell')).status).toBe(200)
    expect(done).toEqual(['sell kitchen'])
  })

  it('a confirmation for one app does not count in another', async () => {
    addConnection(server, { id: 'garden', connector: 'lamps' })
    const other = await owner.confirmed(
      { action: 'lamps.sell', object: 'garden/kitchen' },
      ...(['POST', `${at}/actions/sell`, { lamp: 'kitchen' }] as const),
    )
    expect(other.body).toMatchObject({ detail: 'unconfirmed' })
    expect(done).toEqual([])
  })

  it('level 3 needs the name, and a sign-in of the last ten minutes', async () => {
    expect((await confirmed(owner, 'smash')).body).toEqual({ code: 'invalid', detail: 'typed' })
    expect((await confirmed(owner, 'smash', 'kitchen', 'kitchen')).status).toBe(200)
    server.wait({ minutes: 11 })
    expect((await confirmed(owner, 'smash', 'attic', 'attic')).body).toEqual({
      ...{ code: 'forbidden', detail: 'sign_in_again' },
    })
    expect(done).toEqual(['smash kitchen'])
  })
})

describe('what an action leaves behind', () => {
  it('is in the log, also when it was refused or failed', async () => {
    const guest = await person({ action: 'see' })
    await run(guest, 'on')
    await run(owner, 'on')
    const { body, status } = await run(owner, 'on', 'broken')
    expect({ body, status }).toEqual({
      ...{ status: 502, body: { code: 'refused', detail: 'the bulb is loose' } },
    })
    const own = (await entries()).filter(({ kind }) => kind === 'lamps.on')
    expect(own.map(({ person: who, thing, problem }) => [who?.name, thing, problem])).toEqual([
      ['Marco', 'broken', 'refused'],
      ['Marco', 'kitchen', null],
      ['Anna', 'kitchen', 'forbidden'],
    ])
  })

  it('tells open pages of whoever may see the app', async () => {
    const told: string[] = []
    const stop = listen(server.core, (paths) => void told.push(...paths))
    await run(owner, 'on')
    stop()
    expect(told).toContain('/apps/house')
  })

  it('goes on as a task when it takes long', async () => {
    server.tasks.start()
    const { task } = (await run(owner, 'wire')).body as { task: string }
    await vi.waitFor(async () => {
      expect((await owner.get(`/api/tasks/${task}`)).body).toMatchObject({
        ...{ state: 'done', kind: 'lamps.wire', app: 'house', thing: 'kitchen' },
        log: [{ step: 'run', text: 'pulling the cable' }],
      })
    })
    expect(done).toEqual(['wire kitchen'])
  })

  it('is stopped by whoever may do it, and not after it is done', async () => {
    server.tasks.start()
    const anna = await person({ action: 'manage' })
    await addPerson(server, 'Berta')
    const berta = server.browser()
    await signIn(berta, 'Berta')
    const { task } = (await run(anna, 'wire', 'far')).body as { task: string }
    const path = `/api/tasks/${task}`
    const stop = (browser: Browser) =>
      browser.confirmed({ action: 'task.undo', object: task }, 'DELETE', path)
    await vi.waitFor(async () => {
      expect((await anna.get(path)).body).toMatchObject({
        ...{ state: 'running', canUndo: true, progress: { done: 5, total: 20 } },
      })
    })
    // For somebody else it does not exist.
    expect((await stop(berta)).body).toEqual({ code: 'not_found' })
    expect((await berta.post(`${path}/repeat`)).body).toEqual({ code: 'not_found' })
    expect((await stop(anna)).status).toBe(200)
    gate.resolve(undefined)
    await vi.waitFor(async () => {
      expect((await anna.get(path)).body).toMatchObject({ state: 'undone', canUndo: false })
    })
    expect(done).toEqual([])
    const other = (await run(anna, 'wire')).body as { task: string }
    await vi.waitFor(async () => {
      expect((await anna.get(`/api/tasks/${other.task}`)).body).toMatchObject({
        ...{ state: 'done', canUndo: false },
      })
    })
  })

  it('goes on after a failure only for whoever still has the right', async () => {
    server.tasks.start()
    const anna = await person({ action: 'manage' })
    const { task } = (await run(anna, 'wire', 'broken')).body as { task: string }
    const path = `/api/tasks/${task}`
    await vi.waitFor(async () => {
      expect((await anna.get(path)).body).toMatchObject({ state: 'failed', canRepeat: true })
    })
    server.core.db.delete(grants).run()
    expect((await anna.get(path)).body).toMatchObject({ canRepeat: false, canUndo: false })
    expect((await anna.post(`${path}/repeat`)).body).toEqual({ code: 'forbidden' })
  })
})

describe('SECURITY 9: a file for an app', () => {
  const send = (browser: Browser, lamp = 'kitchen', file = Buffer.alloc(2 * 1024 * 1024)) =>
    browser.pass(`${at}/files/paint?lamp=${lamp}`, file)

  it('passes through, whatever its size, and the service goes on with it', async () => {
    server.tasks.start()
    const anna = await person({ action: 'manage' })
    const { status, body } = await send(anna)
    expect(status).toBe(200)
    const { task } = body as { task: string }
    await vi.waitFor(async () => {
      expect((await anna.get(`/api/tasks/${task}`)).body).toMatchObject({ state: 'done' })
    })
    expect(done).toEqual(['paint kitchen 2097152 of 2097152', 'drying'])
    expect((await entries())[0]).toMatchObject({
      ...{ kind: 'lamps.paint', thing: 'kitchen', problem: null },
    })
  })

  it('is not asked for again when the service fails with it, because it was not kept', async () => {
    server.tasks.start()
    const anna = await person({ action: 'manage' })
    const { task } = (await send(anna, 'broken')).body as { task: string }
    const path = `/api/tasks/${task}`
    await vi.waitFor(async () => {
      expect((await anna.get(path)).body).toMatchObject({ state: 'failed', canRepeat: false })
    })
    expect((await anna.post(`${path}/repeat`)).body).toEqual({ code: 'conflict' })
  })

  it('is not taken from those who may not, and nothing of it gets through', async () => {
    const stranger = await person()
    expect((await send(stranger)).body).toEqual({ code: 'not_found' })
    expect((await send(server.browser())).status).toBe(401)
    expect(done).toEqual([])
  })

  it('is refused before the first byte if the service could not use it', async () => {
    const anna = await person({ action: 'manage' })
    expect((await send(anna, 'painted')).body).toEqual({ code: 'conflict' })
    expect((await send(anna, 'kitchen', Buffer.alloc(0))).status).toBe(400)
    expect(done).toEqual([])
  })

  it('goes only to what takes one, and that does nothing without', async () => {
    const anna = await person({ action: 'manage' })
    const file = Buffer.alloc(10)
    expect((await anna.pass(`${at}/files/on?lamp=kitchen`, file)).body).toEqual({
      code: 'not_found',
    })
    // What needs a question cannot be had without it.
    expect((await anna.pass(`${at}/files/sell?lamp=kitchen`, file)).body).toEqual({
      code: 'forbidden',
    })
    expect((await run(anna, 'paint')).body).toEqual({ code: 'invalid', detail: 'file' })
    expect(done).toEqual([])
  })

  it('needs more than the right to use', async () => {
    const guest = await person({ action: 'use' })
    expect((await send(guest)).body).toEqual({ code: 'forbidden' })
    expect(done).toEqual([])
  })
})

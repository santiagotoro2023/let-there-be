import type { ActivityEntry, Networks, OpenedConsole } from '@let-there-be/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { connector, console, type OpenConsole } from '../connectors/contract.ts'
import { networkSettings, getSetting, setSetting } from '../core/settings.ts'
import {
  addConnection,
  addPerson,
  setUpOwner,
  signIn,
  sitAt,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

/** What was typed, and which ones are open. */
let typed: string[]
let open: Set<string>
let say: (text: string) => void
const door = z.strictObject({ door: z.string().min(1).max(50) })
const house = connector({
  id: 'doors',
  accounts: ['shared'],
  areas: [{ id: 'door', objects: true, actions: ['console.text'] }],
  config: z.strictObject({}),
  every: () => ({ watched: 10, otherwise: 60 }),
  health: () => Promise.resolve(undefined),
  consoles: [
    console({
      ...{ id: 'console.text', area: 'door', need: 'use', input: door },
      object: (input) => input.door,
      open: (_context, input) => {
        open.add(input.door)
        const one: OpenConsole = {
          kind: 'text',
          send: (data) => typed.push(Buffer.from(data).toString()),
          resize: ({ columns, rows }) => typed.push(`${String(columns)}x${String(rows)}`),
          listen: (to) => {
            say = (text) => {
              to.data(Buffer.from(text))
            }
            say('hello')
          },
          close: () => open.delete(input.door),
        }
        return Promise.resolve(one)
      },
    }),
  ],
})

let server: TestServer
let owner: Browser
beforeEach(async () => {
  typed = []
  open = new Set()
  server = await startTestServer({ connectors: [house] })
  owner = (await setUpOwner(server)).browser
  addConnection(server, { id: 'house', connector: 'doors' })
})
afterEach(async () => {
  vi.useRealTimers()
  await server.close()
})

const ask = (browser: Browser, name = 'front') =>
  browser.post('/api/apps/house/consoles/console.text', { door: name })
const tokenFor = async (browser: Browser) => ((await ask(browser)).body as OpenedConsole).token
async function person(...rights: { action: string; area?: string; object?: string }[]) {
  const id = await addPerson(server)
  const ids: string[] = []
  for (const right of rights) {
    const body = { ...{ app: 'house', effect: 'allow', userId: id }, ...right }
    ids.push(((await owner.post('/api/grants', body)).body as { id: string }).id)
  }
  const browser = server.browser()
  await signIn(browser)
  return { browser, ids }
}

describe('SECURITY 4: a console', () => {
  it('passes on what is typed and what comes back, and closes behind whoever leaves', async () => {
    const { socket, said } = await sitAt(server, owner, await tokenFor(owner))
    socket.send(Buffer.from('ls\r'))
    socket.send(JSON.stringify({ columns: 80, rows: 24 }))
    // Neither a size nor something typed.
    socket.send('rm -rf /')
    socket.send(JSON.stringify({ columns: -1, rows: 24 }))
    await vi.waitFor(() => {
      expect(typed).toEqual(['ls\r', '80x24'])
      expect(said()).toBe('hello')
    })
    socket.terminate()
    await vi.waitFor(() => {
      expect([...open]).toEqual([])
    })
    const { entries } = (await owner.get('/api/activity?app=house')).body as {
      entries: ActivityEntry[]
    }
    expect(entries[0]).toMatchObject({ kind: 'doors.console.text', thing: 'front', problem: null })
  })

  it('opens only for whoever may use that one', async () => {
    const guest = await person({ action: 'see' })
    expect((await ask(guest.browser)).body).toEqual({ code: 'forbidden' })
    expect(open.size).toBe(0)
  })

  it('is for the one who asked, once, and not for another page', async () => {
    const other = await person({ action: 'use' })
    const token = await tokenFor(owner)
    const stolen = await sitAt(server, other.browser, token)
    await vi.waitFor(() => {
      expect(stolen.closed()).toBe(4404)
    })
    await expect(sitAt(server, owner, token, 'https://evil.example')).rejects.toThrow('403')
    // All of that has not used it up.
    const { said } = await sitAt(server, owner, token)
    await vi.waitFor(() => {
      expect(said()).toBe('hello')
    })
  })

  it('stays away from the internet unless the owner has said so', async () => {
    const all = getSetting(server.core, networkSettings)
    const near: Networks = { ...all, home: { ...all.home, consoles: false } }
    setSetting(server.core, networkSettings, near)
    expect((await ask(owner)).body).toEqual({ code: 'forbidden', detail: 'network' })
  })

  it('ends when the right for it is taken away', async () => {
    const { browser, ids } = await person({ action: 'use' })
    const token = await tokenFor(browser)
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const { closed } = await sitAt(server, browser, token)
    vi.advanceTimersByTime(6000)
    expect(open.size).toBe(1)
    await owner.delete(`/api/grants/${ids[0] ?? ''}`)
    vi.advanceTimersByTime(6000)
    await vi.waitFor(() => {
      expect(closed()).toBe(4403)
      expect(open.size).toBe(0)
    })
  })

  it('is closed again when nobody looks into it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await tokenFor(owner)
    expect(open.size).toBe(1)
    vi.advanceTimersByTime(31_000)
    expect(open.size).toBe(0)
  })
})

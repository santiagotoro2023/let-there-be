import { activityPage, type ActivityPage } from '@let-there-be/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { record } from '../core/activity.ts'
import { tidyUp } from '../core/housekeeping.ts'
import { activity } from '../db/schema.ts'
import {
  addPerson,
  goodPassword,
  removePerson,
  setUpOwner,
  signIn,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

let server: TestServer
let owner: Browser

beforeEach(async () => {
  server = await startTestServer()
  owner = (await setUpOwner(server)).browser
})
afterEach(() => server.close())

const read = async (browser: Browser, filter = ''): Promise<ActivityPage> =>
  activityPage.parse((await browser.get(`/api/activity${filter}`)).body)
const kinds = async (browser: Browser, filter = '') =>
  (await read(browser, filter)).entries.map(({ kind }) => kind)
const lastOf = async (browser: Browser) => (await read(browser)).entries[0]

describe('SECURITY 7, D43: the activity log', () => {
  it('writes down who, what, to whom and from where', async () => {
    const anna = await addPerson(server)
    await owner.patch(`/api/people/${anna}`, { roleId: 'admin' })
    expect(await lastOf(owner)).toMatchObject({
      person: { name: 'Marco' },
      app: null,
      kind: 'person.changed',
      thing: 'Anna',
      details: { builtInRole: 'admin' },
      from: 'home',
      address: '10.0.0.20',
      problem: null,
    })
  })

  it('also writes down what failed, and why', async () => {
    const { entries } = await read(owner)
    const id = entries[0]?.person?.id ?? ''
    expect((await removePerson(owner, id, 'Marco')).status).toBe(409)
    expect(await lastOf(owner)).toMatchObject({
      kind: 'person.removed',
      thing: 'Marco',
      problem: 'conflict',
    })
  })

  it('keeps the name of what was deleted, and of whoever is gone', async () => {
    const anna = await addPerson(server)
    const browser = server.browser()
    await signIn(browser)
    await removePerson(owner, anna, 'Anna')
    const { entries } = await read(owner)
    expect(entries[0]).toMatchObject({ kind: 'person.removed', thing: 'Anna', problem: null })
    expect(entries[1]).toMatchObject({ kind: 'sign_in', person: { id: anna, name: 'Anna' } })
  })

  it('hears of sign-ins, right and wrong, without what was typed', async () => {
    await addPerson(server)
    const browser = server.browser()
    await signIn(browser, 'Anna', 'wrong-password')
    await signIn(browser, 'my-password-in-the-wrong-field')
    await signIn(browser)
    await browser.delete('/api/session')
    const { entries } = await read(owner)
    // Home shows only the changes, and whoever was turned away.
    const failed = (await read(owner, '?changes=true')).entries
    expect(failed.slice(0, 2)).toMatchObject([{ problem: 'wrong' }, { problem: 'wrong' }])
    expect(entries.slice(0, 4)).toMatchObject([
      { kind: 'sign_out', person: { name: 'Anna' }, problem: null },
      { kind: 'sign_in', person: { name: 'Anna' }, problem: null },
      { kind: 'sign_in', person: null, problem: 'wrong' },
      { kind: 'sign_in', person: { name: 'Anna' }, problem: 'wrong' },
    ])
    const everything = JSON.stringify(server.core.db.select().from(activity).all())
    expect(everything).not.toContain('wrong-password')
    expect(everything).not.toContain('my-password')
    expect(everything).not.toContain(goodPassword)
  })

  it('counts somebody as in only after the second half', async () => {
    const before = await kinds(owner)
    const browser = server.browser()
    await signIn(browser, 'Marco')
    expect(await kinds(owner)).toEqual(before)
    await browser.post('/api/session/code', { code: '000000' })
    expect(await lastOf(owner)).toMatchObject({ person: { name: 'Marco' }, problem: 'wrong' })
  })

  it('shows people only what they did themselves', async () => {
    await addPerson(server)
    const browser = server.browser()
    await signIn(browser)
    expect(await kinds(browser)).toEqual(['sign_in'])
    const marco = (await read(owner)).entries.at(-1)?.person?.id ?? ''
    expect(await kinds(browser, `?person=${marco}`)).toEqual([])
    const { body } = await browser.get('/api/activity/choices')
    expect(body).toMatchObject({ people: [{ name: 'Anna' }], kinds: ['sign_in'] })
  })

  it('names the admin, not the person they are looking as', async () => {
    const anna = await addPerson(server)
    owner.headers = { 'x-view-as': `person:${anna}` }
    expect(await kinds(owner)).toEqual([])
    await owner.delete('/api/session')
    const [last] = server.core.db.select().from(activity).all().slice(-1)
    expect(last).toMatchObject({ kind: 'sign_out', personName: 'Marco' })
  })

  it('finds by every column and gives long lists in parts', async () => {
    for (const name of ['Family', 'Friends', 'Work']) await owner.post('/api/groups', { name })
    server.wait({ days: 2 })
    const since = server.core.now().toISOString()
    record(server.core, { userId: null, app: 'nginx', kind: 'renewed', thing: 'x_%', from: 'app' })
    expect(await kinds(owner, '?app=nginx')).toEqual(['renewed'])
    expect(await kinds(owner, '?from=app')).toEqual(['renewed'])
    expect(await kinds(owner, `?since=${since}`)).toEqual(['renewed'])
    expect(await kinds(owner, '?kind=group.added&thing=fri')).toEqual(['group.added'])
    expect(await kinds(owner, '?thing=%25')).toEqual(['renewed'])
    expect(await kinds(owner, '?result=failed')).toEqual([])
    const [first] = (await read(owner)).entries
    expect(await kinds(owner, `?id=${first?.id ?? ''}`)).toEqual(['renewed'])

    const all = (await read(owner)).entries
    const parts: typeof all = []
    let next: string | null = ''
    while (next !== null) {
      const part: ActivityPage = await read(owner, `?limit=2${next && `&before=${next}`}`)
      parts.push(...part.entries)
      next = part.next
    }
    expect(parts).toEqual(all)
  })

  it('cannot be changed, and is kept for a year', () => {
    const { core } = server
    const { $client } = core.db
    const change = () => $client.prepare("update activity set thing = 'nothing'").run()
    expect(change).toThrow('cannot be changed')
    record(core, { userId: null, kind: 'renewed', from: 'app' })
    // The database goes by the real clock.
    $client.prepare('delete from activity where at < ?').run('2020-01-01')
    const young = new Date().toISOString()
    core.now = () => new Date(young)
    record(core, { userId: null, kind: 'today', from: 'app' })
    expect(() => $client.prepare("delete from activity where kind = 'today'").run()).toThrow(
      'kept for a year',
    )
  })

  it('forgets what is older than a year', () => {
    const { core } = server
    const { now } = core
    core.now = () => new Date('2020-01-01T10:00:00.000Z')
    record(core, { userId: null, kind: 'old', from: 'app' })
    core.now = now
    record(core, { userId: null, kind: 'new', from: 'app' })
    tidyUp(core)
    const left = core.db
      .select()
      .from(activity)
      .all()
      .map(({ kind }) => kind)
    expect(left).not.toContain('old')
    expect(left).toContain('new')
  })
})

describe('SECURITY 5: the devices of others', () => {
  it('are seen and signed out by admins, but not those of an owner', async () => {
    const anna = await addPerson(server)
    const luca = await addPerson(server, 'Luca', 'admin')
    const browser = server.browser()
    await signIn(browser)
    const path = `/api/people/${anna}/sessions`
    const { body } = await owner.get(path)
    const { sessions } = body as { sessions: { id: string; device: string }[] }
    expect(sessions).toMatchObject([{ device: 'Test browser', current: false }])
    const id = sessions[0]?.id ?? ''
    expect((await owner.delete(`/api/people/${luca}/sessions/${id}`)).status).toBe(404)
    expect((await owner.delete(`${path}/${id}`)).status).toBe(200)
    expect(await lastOf(owner)).toMatchObject({
      kind: 'device.signed_out',
      thing: 'Anna',
      details: { device: 'Test browser' },
    })
    expect((await browser.get('/api/me/sessions')).status).toBe(401)
  })
})

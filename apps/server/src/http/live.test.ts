import { heartbeatMs, type AlertsView, type LiveMessage } from '@let-there-be/shared'
import { version } from '../core/version.ts'
import { randomUUIDv7 } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { raise, resolve } from '../core/alerts.ts'
import { isWatched, publish } from '../core/events.ts'
import { tidyUp } from '../core/housekeeping.ts'
import { alerts, grants, sessions, users } from '../db/schema.ts'
import {
  addPerson,
  setUpOwner,
  signIn,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

let server: TestServer
let owner: Browser
let anna: Browser

beforeEach(async () => {
  server = await startTestServer()
  owner = (await setUpOwner(server)).browser
  const id = await addPerson(server)
  allow(id, 'jellyfin')
  anna = server.browser()
  await signIn(anna)
  // What happened until here is no longer news for whoever begins to listen.
  server.wait({ minutes: 1 })
})
afterEach(() => server.close())

const allow = (userId: string, app: string) => {
  server.core.db
    .insert(grants)
    .values({ id: randomUUIDv7(), userId, app, action: 'see', effect: 'allow' })
    .run()
}

/** An open page: what it has heard so far. */
async function listenAs(browser: Browser, headers: Record<string, string> = {}) {
  const heard: LiveMessage[] = []
  const answer = await server.app.inject({
    url: '/api/events',
    remoteAddress: browser.address,
    payloadAsStream: true,
    headers: {
      accept: 'text/event-stream',
      cookie: [...browser.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      ...headers,
    },
  })
  let raw = ''
  const page = {
    heard,
    status: answer.statusCode,
    headers: answer.headers,
    ended: false,
    raw: () => raw,
  }
  answer.stream().on('data', (part: Buffer) => {
    raw += part.toString()
    for (const [, line = ''] of part.toString().matchAll(/^data: (.*)$/gm)) {
      heard.push(JSON.parse(line) as LiveMessage)
    }
  })
  answer.stream().on('close', () => {
    page.ended = true
  })
  await vi.waitFor(() => {
    expect(heard).toEqual([{ type: 'hello', version }])
  })
  return page
}
/** Longer than news are gathered. */
const settle = () => new Promise((done) => setTimeout(done, 300))
const changed = (...paths: string[]) => ({ type: 'changed', paths })

describe('SECURITY 4: the live stream', () => {
  it('tells everybody only what they may know', async () => {
    const pages = { owner: await listenAs(owner), anna: await listenAs(anna) }
    expect(pages.anna.headers).toMatchObject({
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    })
    raise(server.core, { key: 'a', kind: 'silent', app: 'proxmox' })
    await settle()
    expect(pages.owner.heard.slice(1)).toEqual([changed('/alerts')])
    expect(pages.anna.heard.slice(1)).toEqual([])
    raise(server.core, { key: 'b', kind: 'silent', app: 'jellyfin' })
    await settle()
    expect(pages.anna.heard.slice(1)).toEqual([changed('/alerts')])
  })

  it('looks at the rights at that moment, not at those from the beginning', async () => {
    const page = await listenAs(anna)
    server.core.db.delete(grants).run()
    raise(server.core, { key: 'b', kind: 'silent', app: 'jellyfin' })
    await settle()
    expect(page.heard).toHaveLength(1)
  })

  it('hears through the eyes of somebody else what they would hear', async () => {
    const page = await listenAs(owner, { 'x-view-as': 'role:guest' })
    raise(server.core, { key: 'a', kind: 'silent', app: 'proxmox' })
    await settle()
    expect(page.heard).toHaveLength(1)
  })

  it('ends when the session does', async () => {
    const page = await listenAs(anna)
    server.core.db.delete(users).run()
    publish(server.core, ['/anything'], () => true)
    await vi.waitFor(() => {
      expect(page.ended).toBe(true)
    })
    expect(page.heard).toHaveLength(1)
    expect(isWatched(server.core)).toBe(false)
  })

  it('repeats to a new page what has just changed, but only what it may know', async () => {
    raise(server.core, { key: 'a', kind: 'silent', app: 'proxmox' })
    server.wait({ seconds: 20 })
    publish(server.core, ['/tasks'], ({ rights }) => rights.base === 'owner')
    const pages = { owner: await listenAs(owner), anna: await listenAs(anna) }
    await settle()
    expect(pages.owner.heard.slice(1)).toEqual([changed('/alerts', '/tasks')])
    expect(pages.anna.heard.slice(1)).toEqual([])
    server.wait({ seconds: 20 })
    const later = await listenAs(owner)
    await settle()
    expect(later.heard.slice(1)).toEqual([changed('/tasks')])
  })

  it('says one thing once when much happens at the same moment', async () => {
    const page = await listenAs(owner)
    for (let turn = 0; turn < 100; turn += 1) publish(server.core, ['/tasks'], () => true)
    await settle()
    expect(page.heard.slice(1)).toEqual([changed('/tasks')])
  })

  it('shows that it is still there, and does not keep a forgotten page signed in', async () => {
    vi.useFakeTimers({ toFake: ['setInterval'] })
    try {
      const page = await listenAs(anna)
      const before = server.core.db.select().from(sessions).all()
      server.wait({ minutes: 30 })
      vi.advanceTimersByTime(heartbeatMs)
      await settle()
      expect(page.raw()).toContain('\n:\n')
      expect(server.core.db.select().from(sessions).all()).toEqual(before)
      server.wait({ days: 31 })
      vi.advanceTimersByTime(heartbeatMs)
      await settle()
      expect(page.ended).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('is no reason to wait when the server stops', async () => {
    await listenAs(owner)
    const begun = Date.now()
    await server.app.close()
    expect(Date.now() - begun).toBeLessThan(1000)
  })
})

describe('SECURITY 5: a page that nobody touches', () => {
  it('does not keep its session alive', async () => {
    const used = () =>
      server.core.db
        .select()
        .from(sessions)
        .all()
        .map((one) => one.lastUsedAt)
    const before = used()
    server.wait({ minutes: 30 })
    anna.headers = { 'x-idle': '1' }
    owner.headers = { 'x-idle': '1' }
    await anna.get('/api/alerts')
    await owner.get('/api/alerts')
    expect(used()).toEqual(before)
    anna.headers = {}
    await anna.get('/api/alerts')
    expect(used()).not.toEqual(before)
  })
})

describe('SCREENS 7: alerts', () => {
  const read = async (browser: Browser) => (await browser.get('/api/alerts')).body as AlertsView
  const thingsOf = (all: AlertsView['open']) => all.map(({ kind, app }) => `${kind} ${app ?? ''}`)

  it('are there once per cause, newest first, and end by themselves', async () => {
    const { core } = server
    raise(core, { key: 'a', kind: 'silent', app: 'proxmox' })
    server.wait({ minutes: 1 })
    raise(core, { key: 'b', kind: 'silent', app: 'jellyfin' })
    raise(core, { key: 'a', kind: 'silent', app: 'proxmox' })
    expect(thingsOf((await read(owner)).open)).toEqual(['silent jellyfin', 'silent proxmox'])
    resolve(core, 'a')
    const { open, resolved } = await read(owner)
    expect(thingsOf(open)).toEqual(['silent jellyfin'])
    expect(resolved[0]?.endedAt).toBe(core.now().toISOString())
    raise(core, { key: 'a', kind: 'silent', app: 'proxmox' })
    expect((await read(owner)).open).toHaveLength(2)
  })

  it('show nobody that there is an app they may not see', async () => {
    const { core } = server
    raise(core, { key: 'a', kind: 'silent', app: 'proxmox' })
    raise(core, { key: 'b', kind: 'silent', app: 'jellyfin' })
    raise(core, { key: 'c', kind: 'job_failed', thing: 'housekeeping' })
    expect(thingsOf((await read(anna)).open)).toEqual(['silent jellyfin'])
    const hidden = core.db.select().from(alerts).all()
    for (const { id, app } of hidden.filter((one) => one.app !== 'jellyfin')) {
      const { body } = await anna.post(`/api/alerts/${id}/mute`, { hours: 1 })
      expect(body, app ?? '').toEqual({ code: 'not_found' })
    }
  })

  it('are muted by each for themselves, also when the cause comes back', async () => {
    const { core } = server
    raise(core, { key: 'b', kind: 'silent', app: 'jellyfin' })
    const id = (await read(anna)).open[0]?.id ?? ''
    expect((await anna.post(`/api/alerts/${id}/mute`, { hours: 2 })).status).toBe(400)
    expect((await anna.post(`/api/alerts/${id}/mute`, { hours: 24 })).status).toBe(200)
    resolve(core, 'b')
    raise(core, { key: 'b', kind: 'silent', app: 'jellyfin' })
    const tomorrow = new Date(core.now().getTime() + 24 * 3_600_000).toISOString()
    expect((await read(anna)).open[0]?.mutedUntil).toBe(tomorrow)
    expect((await read(owner)).open[0]?.mutedUntil).toBeNull()
    await anna.delete(`/api/alerts/${id}/mute`)
    expect((await read(anna)).open[0]?.mutedUntil).toBeNull()
    await anna.post(`/api/alerts/${id}/mute`, { hours: 1 })
    server.wait({ hours: 2 })
    expect((await read(anna)).open[0]?.mutedUntil).toBeNull()
  })

  it('are forgotten three months after they ended, never before', () => {
    const { core } = server
    raise(core, { key: 'a', kind: 'silent', app: 'proxmox' })
    raise(core, { key: 'b', kind: 'silent', app: 'jellyfin' })
    resolve(core, 'a')
    server.wait({ days: 89 })
    tidyUp(core)
    expect(core.db.select().from(alerts).all()).toHaveLength(2)
    server.wait({ days: 2 })
    tidyUp(core)
    expect(core.db.select().from(alerts).all()).toMatchObject([{ key: 'b' }])
  })
})

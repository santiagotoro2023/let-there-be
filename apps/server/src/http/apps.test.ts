import { X509Certificate } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer as createPlain, type RequestListener, type Server } from 'node:http'
import { createServer } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AlertsView, App, CheckedAddress, NewApp } from '@let-there-be/shared'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { connectors } from '../connectors/index.ts'
import { Apps, isEmbeddable } from '../core/apps.ts'
import { listen } from '../core/events.ts'
import { alertMutes, connections, credentials, grants } from '../db/schema.ts'
import {
  addAdmin,
  addConnection,
  addPerson,
  machines,
  origin,
  setUpOwner,
  signIn,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'
import { certificateFor } from './certificate.ts'

let dir: string
let plain: Server
let secure: Server
let fingerprint: string
/** What the made-up app answers. */
let status = 200
let headers: Record<string, string> = {}
let asked = 0

const answer: RequestListener = (request, reply) => {
  asked += 1
  if (request.url === '/elsewhere') {
    reply.writeHead(302, { location: 'https://sign-in.example/' }).end()
  } else reply.writeHead(status, headers).end('hello')
}
const addressOf = (server: Server, scheme = 'http') =>
  `${scheme}://localhost:${String((server.address() as AddressInfo).port)}/`

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  const own = await certificateFor('localhost', join(dir, 'cert'))
  fingerprint = new X509Certificate(own.cert).fingerprint256
  plain = createPlain(answer)
  secure = createServer(own, answer)
  await Promise.all(
    [plain, secure].map(
      (one) => new Promise<void>((resolve) => one.listen(0, 'localhost', resolve)),
    ),
  )
  writeFileSync(join(dir, 'index.html'), '<title>Let There Be</title>')
})
afterAll(() => {
  plain.close()
  secure.close()
  rmSync(dir, { recursive: true })
})

let server: TestServer
let marco: Browser
beforeEach(async () => {
  status = 200
  headers = {}
  asked = 0
  server = await startTestServer({ web: dir })
  ;({ browser: marco } = await setUpOwner(server))
})
afterEach(async () => {
  await server.close()
})

const entry = (change: Partial<NewApp> = {}): NewApp => ({
  ...{ name: 'Films', entry: null, category: 'media', address: addressOf(plain) },
  ...{ fingerprint: null, embed: false, roleIds: [], groupIds: [] },
  ...change,
})
const add = async (change: Partial<NewApp> = {}) => {
  const added = await marco.post('/api/apps', entry(change))
  return { ...added, id: (added.body as { id: string }).id }
}
const appsOf = async (browser: Browser) =>
  ((await browser.get('/api/apps')).body as { apps: App[] }).apps
const alertsOf = async (browser: Browser) => (await browser.get('/api/alerts')).body as AlertsView
const check = async (address: string, more = {}) => {
  const answered = await marco.post('/api/apps/check', { address, ...more })
  return { ...answered, body: answered.body as CheckedAddress }
}
const person = async (name: string, roleId = 'guest') => {
  const id = await addPerson(server, name, roleId)
  const browser = server.browser()
  await signIn(browser, name)
  return { id, browser }
}
/** Asks every app whose turn it is, and waits for the answers. */
const round = async () => {
  const never = new AbortController().signal
  await server.apps.watch.run(server.core, never)
  await server.apps.settled()
}
const remove = (browser: Browser, id: string, typed: string) =>
  browser.confirmed({ action: 'app.remove', object: id, typed }, 'DELETE', `/api/apps/${id}`)

describe('an address is looked at before it is added', () => {
  it('without a scheme too, HTTPS first', async () => {
    const { host } = new URL(addressOf(plain))
    expect((await check(host)).body).toEqual({
      ...{ address: `http://${host}/`, certificate: null },
      // Our own address is secure, so a browser would show nothing.
      embeddable: false,
    })
    const other = new URL(addressOf(secure)).host
    expect((await check(other)).body.address).toBe(`https://${other}/`)
  })

  it('and says nothing about the page before its certificate is confirmed', async () => {
    const before = asked
    const { body } = await check(addressOf(secure, 'https'))
    expect(body).toMatchObject({ certificate: { fingerprint, trusted: false }, embeddable: null })
    expect(asked).toBe(before)
    const sure = await check(addressOf(secure, 'https'), { fingerprint })
    expect(sure.body.embeddable).toBe(true)
    headers = { 'x-frame-options': 'SAMEORIGIN' }
    const refused = await check(addressOf(secure, 'https'), { fingerprint })
    expect(refused.body.embeddable).toBe(false)
  })

  it('and names the problem if nobody answers or it is no address', async () => {
    expect(await check('http://localhost:1')).toMatchObject({ body: { code: 'unreachable' } })
    expect((await check('https://name:word@localhost')).status).toBe(400)
  })

  it('and sees from its headers whether it lets itself be shown', () => {
    const own = new URL('https://home.example.com')
    const shown = (policy: string, frame?: string) =>
      isEmbeddable(
        {
          headers: {
            'content-security-policy': policy,
            ...(frame && { 'x-frame-options': frame }),
          },
        },
        own,
      )
    expect(shown("default-src 'self'")).toBe(true)
    expect(shown("default-src 'self'", 'DENY')).toBe(false)
    expect(shown("frame-ancestors 'self'")).toBe(false)
    expect(shown("frame-ancestors 'self' https://home.example.com", 'DENY')).toBe(true)
    expect(shown('frame-ancestors *.example.com')).toBe(true)
    expect(shown('frame-ancestors *.example.org')).toBe(false)
    expect(shown("frame-ancestors *,frame-ancestors 'none'")).toBe(false)
  })
})

describe('a connected app', () => {
  it('is known by a readable ID, never by the same one twice', async () => {
    const ids = [
      await add({ name: 'Bücher & Co' }),
      await add({ entry: 'jellyfin', address: 'https://one.example.com/' }),
      await add({ entry: 'jellyfin', address: 'https://two.example.com/' }),
      await add({ name: '映画', address: 'https://three.example.com/' }),
    ].map(({ id }) => id)
    expect(ids).toEqual(['bucher-co', 'jellyfin', 'jellyfin-2', 'app'])
    expect((await add({ address: 'https://one.example.com/' })).body).toEqual({
      ...{ code: 'conflict', detail: 'address_taken' },
    })
  })

  it('goes offline and comes back, with one alert in between', async () => {
    await add()
    expect(await appsOf(marco)).toMatchObject([{ id: 'films', state: 'waiting' }])
    await round()
    expect(await appsOf(marco)).toMatchObject([{ state: 'online', problem: null }])
    status = 503
    for (let turn = 1; turn <= 3; turn++) {
      server.wait({ minutes: 2 })
      await round()
      // Never one without the other: a page that says "Everything is running." has to be right.
      expect(await appsOf(marco)).toMatchObject([
        turn < 3
          ? { state: 'online', problem: null }
          : { state: 'unreachable', problem: 'unreachable' },
      ])
      expect((await alertsOf(marco)).open).toHaveLength(turn < 3 ? 0 : 1)
    }
    // Another setting does not mean that it is well again.
    await marco.patch('/api/apps/films', { settings: { minutes: 5 } })
    expect((await alertsOf(marco)).open).toHaveLength(1)
    expect((await alertsOf(marco)).open).toMatchObject([
      { kind: 'silent', app: 'films', thing: 'Films' },
    ])
    status = 401
    server.wait({ minutes: 2 })
    await round()
    expect(await appsOf(marco)).toMatchObject([{ state: 'online' }])
    expect((await alertsOf(marco)).open).toEqual([])
    expect((await alertsOf(marco)).resolved).toHaveLength(1)
  })

  it('is asked only when it is its turn', async () => {
    await add()
    await round()
    await round()
    expect(asked).toBe(1)
    server.wait({ seconds: 61 })
    await round()
    expect(asked).toBe(2)
    await marco.patch('/api/apps/films', { settings: { minutes: 60 } })
    await round()
    server.wait({ minutes: 59 })
    await round()
    expect(asked).toBe(3)
  })

  it('counts as alive where it sends people to a sign-in, or as the admin says', async () => {
    await add({ address: `${addressOf(plain)}elsewhere` })
    await round()
    expect(await appsOf(marco)).toMatchObject([{ state: 'online' }])
    status = 418
    await marco.patch('/api/apps/films', { address: addressOf(plain) })
    for (let turn = 1; turn <= 3; turn++) {
      await round()
      server.wait({ minutes: 2 })
    }
    expect(await appsOf(marco)).toMatchObject([{ state: 'unreachable' }])
    await marco.patch('/api/apps/films', { settings: { expected: [418] } })
    await round()
    expect(await appsOf(marco)).toMatchObject([{ state: 'online' }])
    expect((await marco.get('/api/apps/films/settings')).body).toMatchObject({
      settings: { expected: [418] },
    })
    const wrong = await marco.patch('/api/apps/films', { settings: { password: 'x' } })
    expect(wrong.body).toEqual({ code: 'invalid', detail: 'settings' })
  })

  it('with another certificate than the confirmed one is an alert at once', async () => {
    await add({ address: addressOf(secure, 'https'), fingerprint })
    await round()
    expect(await appsOf(marco)).toMatchObject([{ state: 'online' }])
    const other = fingerprint.replaceAll(/[\dA-F]{2}/g, 'AA')
    await marco.patch('/api/apps/films', { fingerprint: other })
    await round()
    expect(await appsOf(marco)).toMatchObject([{ problem: 'certificate_changed' }])
    expect((await alertsOf(marco)).open).toMatchObject([{ kind: 'certificate' }])

    // Then it does not answer at all: another problem, so another alert.
    await marco.patch('/api/apps/films', { address: 'http://localhost:1/' })
    for (let turn = 1; turn <= 3; turn++) {
      await round()
      server.wait({ minutes: 2 })
    }
    expect((await alertsOf(marco)).open).toMatchObject([{ kind: 'silent' }])
    expect((await alertsOf(marco)).resolved).toMatchObject([{ kind: 'certificate' }])
  })

  it('that moves takes neither its certificate nor its credentials along', async () => {
    await add({ address: addressOf(secure, 'https'), fingerprint })
    const row = { id: 'c', connectionId: 'films', field: 'key', sealed: Buffer.from('x') }
    server.core.db
      .insert(credentials)
      .values({ ...row, changedAt: '' })
      .run()
    await marco.patch('/api/apps/films', { name: 'Movies' })
    expect(server.core.db.select().from(credentials).all()).toHaveLength(1)
    await marco.patch('/api/apps/films', { address: 'https://other.example.com/' })
    expect(server.core.db.select().from(credentials).all()).toEqual([])
    expect((await marco.get('/api/apps/films/settings')).body).toMatchObject({ fingerprint: null })
  })

  it('goes only after its name was typed, and leaves no right behind', async () => {
    await add({ roleIds: ['guest'] })
    server.core.db
      .insert(alertMutes)
      .values({
        ...{ userId: (await person('Ben')).id, key: 'app:films', until: '2027-01-01T00:00:00Z' },
      })
      .run()
    expect((await marco.delete('/api/apps/films')).status).toBe(403)
    expect((await remove(marco, 'films', 'Musik')).status).toBe(400)
    expect((await remove(marco, 'films', 'Films')).status).toBe(200)
    expect(await appsOf(marco)).toEqual([])
    expect(server.core.db.select().from(grants).all()).toEqual([])
    expect(server.core.db.select().from(alertMutes).all()).toEqual([])
  })
})

describe('SECURITY 4: an app somebody may not see', () => {
  it('does not exist for them, and every page is told when that changes', async () => {
    await add({ name: 'Films', roleIds: ['guest'] })
    await add({ name: 'Money', address: 'https://money.example.com/' })
    const { browser: guest, id } = await person('Gina')
    expect((await appsOf(guest)).map((app) => app.name)).toEqual(['Films'])
    const told: string[] = []
    const stop = listen(server.core, (paths) => void told.push(...paths))
    const right = { app: 'money', action: 'see', effect: 'allow', userId: id }
    expect((await marco.post('/api/grants', right)).status).toBe(200)
    stop()
    expect(told).toContain('/apps')
    expect((await appsOf(guest)).map((app) => app.name)).toEqual(['Films', 'Money'])
  })

  it('also if they are an admin: not in the log, not in dialogs, not for changes', async () => {
    await add({ name: 'Money', address: 'https://money.example.com/' })
    const { browser, id } = await addAdmin(server)
    const seen = async () => JSON.stringify((await browser.get('/api/activity')).body)
    expect(await seen()).toContain('Money')
    const ban = { app: 'money', action: 'see', effect: 'never', userId: id }
    expect((await marco.post('/api/grants', ban)).status).toBe(200)
    expect(await appsOf(browser)).toEqual([])
    const about = await browser.get('/api/activity?app=money')
    expect(about.body).toMatchObject({ entries: [] })
    expect((await browser.get('/api/apps/money/settings')).status).toBe(404)
    expect((await browser.patch('/api/apps/money', { name: 'Mine' })).status).toBe(404)
    expect((await remove(browser, 'money', 'Money')).status).toBe(404)
  })

  it('is not in any answer to a guest, whatever they ask for', async () => {
    await add({ name: 'Films', roleIds: ['guest'] })
    const { browser: guest } = await person('Gina')
    const about = async (id: string) => {
      const answers: Record<string, unknown> = {}
      for (const route of server.app.apiRoutes) {
        const [method, path = ''] = route.split(' ')
        // The stream never ends. What it says to whom is in live.test.ts.
        if (method !== 'GET' || path === '/api/events') continue
        const { status: code, body } = await guest.get(
          path.replace(':id', id).replace(':read', 'things'),
        )
        answers[path] = [code, body]
      }
      const deed = { action: 'app.remove', object: id, typed: 'Zebra' }
      answers.confirm = (await guest.post('/api/confirmations', deed)).body
      answers.change = (await guest.patch(`/api/apps/${id}`, { name: 'Mine' })).body
      answers.log = (await guest.get(`/api/activity?app=${id}`)).body
      answers.mute = (await guest.get('/api/activity?text=zebra')).body
      return answers
    }
    const { id } = await add({ name: 'Zebra', address: addressOf(secure), fingerprint })
    status = 503
    for (let turn = 1; turn <= 3; turn++) {
      server.wait({ minutes: 2 })
      await round()
    }
    // It has everything that could give it away: an entry in the log and an alert.
    expect(id).toBe('zebra')
    expect((await alertsOf(marco)).open.map(({ thing }) => thing)).toContain('Zebra')
    const answers = await about(id)
    expect(Object.keys(answers).length).toBeGreaterThan(20)
    expect(JSON.stringify(answers)).toContain('Films')
    expect(JSON.stringify(answers)).not.toMatch(/zebra/i)
    // Nor can they tell from an error that they have guessed right.
    expect(answers).toEqual(await about('nothing-like-that'))
  })

  it('and who may see but not manage it cannot change it', async () => {
    await add()
    const { browser, id } = await addAdmin(server)
    await marco.post('/api/grants', { app: 'films', action: 'manage', effect: 'never', userId: id })
    expect(await appsOf(browser)).toHaveLength(1)
    expect((await browser.patch('/api/apps/films', { name: 'Mine' })).status).toBe(403)
  })
})

describe('a right', () => {
  it('names an app, a part and an action that exist', async () => {
    await server.close()
    server = await startTestServer({ connectors: [machines] })
    ;({ browser: marco } = await setUpOwner(server))
    addConnection(server, { id: 'pve', connector: 'machines' })
    const give = async (right: object) => {
      const base = { app: 'pve', action: 'see', effect: 'allow', roleId: 'guest' }
      return (await marco.post('/api/grants', { ...base, ...right })).status
    }
    expect(await give({})).toBe(200)
    expect(await give({ area: 'guest', action: 'delete', object: '102' })).toBe(200)
    expect(await give({ app: 'other' })).toBe(400)
    expect(await give({ area: 'films' })).toBe(400)
    expect(await give({ area: 'guest', action: 'fly' })).toBe(400)
    expect(await give({ action: 'delete' })).toBe(400)
    expect(await give({ object: '102' })).toBe(400)
  })
})

describe('SECURITY 8 and 9: an embedded app', () => {
  const frames = async (browser: Browser, host?: string) => {
    const cookie = [...browser.cookies].map(([name, value]) => `${name}=${value}`).join('; ')
    const page = await server.app.inject({
      ...{ url: '/', remoteAddress: '10.0.0.20' },
      headers: { accept: 'text/html', cookie, host: host ?? new URL(origin).host },
    })
    return /frame-src (.*)$/.exec(String(page.headers['content-security-policy']))?.[1]
  }

  it('may be framed only for those who may see it', async () => {
    await add({ address: 'https://films.example.com/web/', embed: true, roleIds: ['member'] })
    await add({ name: 'Linked', address: 'https://linked.example.com/' })
    expect(await frames(marco)).toBe('https://films.example.com')
    expect(await frames((await person('Mia', 'member')).browser)).toBe('https://films.example.com')
    expect(await frames((await person('Gina')).browser)).toBe("'none'")
    expect(await frames(server.browser())).toBe("'none'")
  })

  it('is never at our own address', async () => {
    const own = await add({ address: `${origin}/other/`, embed: true })
    expect(own.body).toEqual({ code: 'invalid', detail: 'own_address' })
    const insecure = await add({ embed: true })
    expect(insecure.body).toEqual({ code: 'invalid', detail: 'insecure' })
    // The emergency entrance is ours as well.
    await add({ address: 'https://10.0.0.5:8443/', embed: true })
    expect(await frames(marco)).toBe('https://10.0.0.5:8443')
    expect(await frames(marco, '10.0.0.5:8443')).toBe("'none'")
  })
})

it('moves an app up that was only a tile before there was more for it', () => {
  const settings = { minutes: 5, expected: [418] }
  const old = { connector: 'tile', settings }
  addConnection(server, { ...{ id: 'ai', entry: 'ollama' }, ...old })
  addConnection(server, {
    ...{ id: 'shown', entry: 'ollama' },
    connector: 'tile',
    settings: { ...settings, embed: true },
  })
  addConnection(server, { id: 'own', ...old })
  // Our agent answers for this one, and it is somewhere else than what was typed.
  addConnection(server, { ...{ id: 'web', entry: 'nginx' }, ...old })
  new Apps(server.core, connectors)
  const all = server.core.db.select().from(connections).all()
  expect(all.map(({ id, connector, settings: kept }) => [id, connector, kept])).toEqual([
    ['ai', 'ollama', {}],
    ['shown', 'ollama', { embed: true }],
    ['own', 'tile', settings],
    ['web', 'tile', settings],
  ])
})

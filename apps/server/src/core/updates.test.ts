import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { activity, alerts } from '../db/schema.ts'
import { startTestServer, type TestServer } from '../testing/server.ts'
import { isNewer, Updates } from './updates.ts'

/** The parts that count, as api.github.com gives them (looked at on 29.12.2026). */
const release = {
  tag_name: 'v1.3.0',
  html_url: 'https://github.com/santiagotoro2023/let-there-be/releases/tag/v1.3.0',
  draft: false,
  prerelease: false,
  published_at: '2026-12-28T21:30:17Z',
}

let server: TestServer
let github: Server
let dir: string
let updates: Updates
let reply: { status: number; body: unknown }
let asked: IncomingHttpHeaders[]

const signal = new AbortController().signal
const say = (state: string, version: string, problem = '', at = new Date()) => {
  const said = { state, version, problem, at: at.toISOString() }
  writeFileSync(join(dir, 'updates/status.json'), JSON.stringify(said))
}
const open = () =>
  server.core.db
    .select()
    .from(alerts)
    .all()
    .filter(({ endedAt }) => endedAt === null)

beforeEach(async () => {
  reply = { status: 200, body: release }
  asked = []
  github = createServer((request, answer) => {
    asked.push(request.headers)
    answer.writeHead(reply.status).end(JSON.stringify(reply.body))
  })
  await new Promise<void>((done) => github.listen(0, '127.0.0.1', done))
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  mkdirSync(join(dir, 'request'))
  mkdirSync(join(dir, 'updates'))
  server = await startTestServer()
  updates = make('1.2.9')
})
afterEach(async () => {
  await server.close()
  github.close()
  rmSync(dir, { recursive: true })
})
const make = (version: string) =>
  new Updates(
    server.core,
    {
      releases: new URL(
        `http://127.0.0.1:${String((github.address() as AddressInfo).port)}/latest`,
      ),
      ...{ requestDir: join(dir, 'request'), updatesDir: join(dir, 'updates') },
    },
    version,
  )

it('knows which version is newer', () => {
  expect(isNewer('1.10.0', '1.9.9')).toBe(true)
  expect(isNewer('2.0.0', '1.9.9')).toBe(true)
  expect(isNewer('1.9.9', '1.10.0')).toBe(false)
  expect(isNewer('1.2.3', '1.2.3')).toBe(false)
  expect(isNewer('nonsense', '1.2.3')).toBe(false)
})

describe('an update', () => {
  it('is looked for once a day, without a word about who asks', async () => {
    await updates.watch.run(server.core, signal)
    await updates.watch.run(server.core, signal)
    expect(asked).toHaveLength(1)
    expect(Object.keys(asked[0] ?? {}).sort()).toEqual([
      'accept',
      'accept-encoding',
      'connection',
      'host',
      'user-agent',
      'x-github-api-version',
    ])
    expect(asked[0]?.['user-agent']).toBe('let-there-be')
    expect(updates.view()).toMatchObject({
      ...{ current: '1.2.9', failed: false, canInstall: true, progress: null },
      next: { version: '1.3.0', url: release.html_url },
    })
    expect(open()).toMatchObject([{ kind: 'update_new', thing: '1.3.0' }])
    server.wait({ days: 1 })
    await updates.watch.run(server.core, signal)
    expect(asked).toHaveLength(2)
  })

  it('is not looked for if nobody wants that, or nobody is there to ask', async () => {
    updates.setWatch(false)
    await updates.watch.run(server.core, signal)
    await new Updates(server.core).look()
    expect(asked).toEqual([])
  })

  it.each([
    ['another shape', { status: 200, body: { tag_name: 'nightly' } }],
    [
      'a page somewhere else',
      { status: 200, body: { ...release, html_url: 'https://evil.example/' } },
    ],
    ['a refusal', { status: 403, body: {} }],
  ])('says so when the answer is %s, and raises no alarm', async (_, given) => {
    reply = given
    await updates.look()
    expect(updates.view()).toMatchObject({ next: null, failed: true, lookedAt: null })
    expect(open()).toEqual([])
  })

  it('does not exist before the first release', async () => {
    reply = { status: 404, body: { message: 'Not Found' } }
    await updates.look()
    expect(updates.view()).toMatchObject({ next: null, failed: false })
    expect(updates.view().lookedAt).not.toBeNull()
  })

  it('is asked for with the version that is known, and only once', async () => {
    await updates.look()
    expect(() => {
      updates.install('9.9.9')
    }).toThrow('not_found')
    updates.install('1.3.0')
    expect(readFileSync(join(dir, 'request/version'), 'utf8')).toBe('1.3.0')
    expect(updates.view().progress).toMatchObject({ state: 'waiting', version: '1.3.0' })
    expect(() => {
      updates.install('1.3.0')
    }).toThrow('conflict')
    rmSync(join(dir, 'request/version'))
    say('running', '1.3.0')
    expect(updates.view().progress).toMatchObject({ state: 'running' })
    expect(() => {
      updates.install('1.3.0')
    }).toThrow('conflict')
    // It went back by itself. Now it can be tried again.
    say('failed', '1.3.0', 'start')
    expect(updates.view().progress).toMatchObject({ state: 'failed', problem: 'start' })
    updates.install('1.3.0')
    expect(existsSync(join(dir, 'request/version'))).toBe(true)
  })

  it('that never ended counts as failed, and one that is over is no news', () => {
    say('running', '1.3.0', '', new Date(Date.now() - 16 * 60_000))
    expect(updates.view().progress).toMatchObject({ state: 'failed', problem: 'stuck' })
    say('done', '1.3.0')
    expect(updates.view().progress).toBeNull()
    say('failed', '1.2.0', 'start')
    expect(updates.view().progress).toBeNull()
    writeFileSync(join(dir, 'updates/status.json'), '{"state":"<b>"')
    expect(updates.view().progress).toBeNull()
  })

  it('cannot be asked for where no machine listens', async () => {
    await updates.look()
    rmSync(join(dir, 'request'), { recursive: true })
    expect(updates.view().canInstall).toBe(false)
    expect(() => {
      updates.install('1.3.0')
    }).toThrow('conflict')
  })

  it('stands in the activity log once it runs, and the bell is quiet again', async () => {
    updates.greet()
    await updates.look()
    expect(open()).toHaveLength(1)
    const next = make('1.3.0')
    next.greet()
    next.greet()
    expect(open()).toEqual([])
    const entries = server.core.db.select().from(activity).all()
    expect(entries).toMatchObject([
      { kind: 'update.installed', thing: 'Let There Be 1.3.0', from: 'app' },
    ])
  })
})

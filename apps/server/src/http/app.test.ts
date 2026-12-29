import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apiError } from '@let-there-be/shared'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { openDatabase, type Db } from '../db/open.ts'
import { createLog } from '../log.ts'
import { createApp } from './app.ts'
import { Problem } from './problem.ts'
import { addRoute } from './route.ts'

let dir: string
let db: Db
let app: FastifyInstance
let logged: string[]

const own = { origin: 'https://home.example.com', 'x-requested-with': 'let-there-be' }

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  mkdirSync(join(dir, 'web/assets'), { recursive: true })
  writeFileSync(join(dir, 'web/index.html'), '<!doctype html><title>Let There Be</title>')
  writeFileSync(join(dir, 'web/assets/main-abc.js'), 'export {}')
  db = await openDatabase({
    file: join(dir, 'let-there-be.db'),
    migrations: join(import.meta.dirname, '../../migrations'),
    backupDir: join(dir, 'backup'),
  })
  logged = []
  app = await createApp({
    config: { origin: new URL('https://home.example.com'), trustedProxies: ['10.0.0.2'] },
    db,
    log: createLog({ write: (line) => void logged.push(line) }, 'debug'),
    web: join(dir, 'web'),
  })
  addRoute(
    app,
    {
      method: 'POST',
      path: '/api/echo',
      access: 'anyone',
      body: z.object({ password: z.string().min(3) }),
      reply: z.strictObject({ length: z.number() }),
      handle: ({ body }) => {
        if (body.password === 'crash') throw new Error('something with crash in it')
        if (body.password === 'busy') throw new Problem('too_many', { retryAfterMs: 1500 })
        if (body.password === 'chatty') return { length: 1, more: 'than promised' }
        return { length: body.password.length }
      },
    },
    true,
  )
})
afterEach(async () => {
  await app.close()
  db.$client.close()
  rmSync(dir, { recursive: true })
})

const send = (payload: unknown, headers: Record<string, string> = own) =>
  app.inject({ method: 'POST', url: '/api/echo', headers, payload: payload as object })

describe('answers', () => {
  it('are checked on the way in, and say where but not what', async () => {
    expect((await send({ password: 'secret' })).json()).toEqual({ length: 6 })
    const wrong = await send({ password: 'ab' })
    expect(wrong.statusCode).toBe(400)
    expect(wrong.json()).toEqual({ code: 'invalid', detail: 'password' })
  })

  it('are checked on the way out', async () => {
    expect((await send({ password: 'chatty' })).statusCode).toBe(500)
  })

  it('never show what went wrong inside, but the log does', async () => {
    const answer = await send({ password: 'crash' })
    expect(answer.statusCode).toBe(500)
    expect(answer.json()).toEqual({ code: 'internal' })
    expect(logged.join('')).toContain('something with crash in it')
  })

  it('say when to try again', async () => {
    const answer = await send({ password: 'busy' })
    expect(answer.statusCode).toBe(429)
    expect(answer.headers['retry-after']).toBe('2')
  })

  it('have one shape for every error', async () => {
    const broken = await app.inject({
      method: 'POST',
      url: '/api/echo',
      headers: { ...own, 'content-type': 'application/json' },
      payload: '{"password":',
    })
    const missing = await app.inject('/api/nothing')
    expect(broken.statusCode).toBe(400)
    expect(missing.statusCode).toBe(404)
    for (const answer of [broken, missing]) apiError.parse(answer.json())
  })

  it('are never kept by a browser', async () => {
    expect((await send({ password: 'secret' })).headers['cache-control']).toBe('no-store')
  })

  it('leave the part after the question mark out of the log', async () => {
    await app.inject('/api/nothing?code=abcdef')
    expect(logged.join('')).toContain('/api/nothing')
    expect(logged.join('')).not.toContain('abcdef')
  })
})

describe('SECURITY 4: a route', () => {
  it('that does not say who may call it stops the start', () => {
    expect(() => app.get('/api/open', () => 'hello')).toThrow(/does not say who may call it/)
  })
})

describe('SECURITY 5: writes', () => {
  const body = { password: 'secret' }

  it.each([
    ['nothing', {}],
    ['no header', { origin: own.origin }],
    ['no origin', { 'x-requested-with': 'let-there-be' }],
    ['another page', { ...own, origin: 'https://evil.example' }],
    ['the name without https', { ...own, origin: 'http://home.example.com' }],
    [
      'a foreign name for this machine',
      { ...own, origin: 'https://evil.example', host: 'evil.example' },
    ],
    ['another address', { ...own, origin: 'https://10.0.0.9:8443', host: '10.0.0.5:8443' }],
  ])('are refused with %s', async (_what, headers) => {
    expect((await send(body, headers)).statusCode).toBe(403)
  })

  it('work through the emergency entrance', async () => {
    const headers = { ...own, origin: 'https://10.0.0.5:8443', host: '10.0.0.5:8443' }
    expect((await send(body, headers)).statusCode).toBe(200)
  })
})

describe('SECURITY 9: headers', () => {
  it.each(['/', '/api/nothing', '/healthz', '/assets/main-abc.js'])('are on %s', async (url) => {
    const { headers } = await app.inject({ url, headers: { host: 'home.example.com' } })
    expect(headers['content-security-policy']).toBe(
      "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; frame-src 'none'",
    )
    expect(headers['referrer-policy']).toBe('no-referrer')
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['cross-origin-opener-policy']).toBe('same-origin')
    expect(headers['strict-transport-security']).toBe('max-age=31536000')
  })

  it('demand HTTPS only on the domain name', async () => {
    const { headers } = await app.inject({ url: '/', headers: { host: '10.0.0.5:8443' } })
    expect(headers['strict-transport-security']).toBeUndefined()
  })
})

describe('pages', () => {
  const page = { accept: 'text/html' }

  it('come for every address that is not a file', async () => {
    const { body, headers } = await app.inject({ url: '/a/proxmox/vm/102', headers: page })
    expect(body).toContain('<title>Let There Be</title>')
    expect(headers['cache-control']).toBe('no-cache')
  })

  it('do not hide a missing file or call', async () => {
    expect((await app.inject('/assets/old.js')).statusCode).toBe(404)
    expect((await app.inject({ url: '/api/nothing', headers: page })).statusCode).toBe(404)
  })

  it('keep files with a hash forever', async () => {
    const { headers } = await app.inject('/assets/main-abc.js')
    expect(headers['cache-control']).toContain('immutable')
  })
})

describe('/healthz', () => {
  it('says 200 while the database answers, and nothing else', async () => {
    const well = await app.inject('/healthz')
    expect([well.statusCode, well.body]).toEqual([200, ''])
    db.$client.close()
    const ill = await app.inject('/healthz')
    expect([ill.statusCode, ill.body]).toEqual([503, ''])
  })
})

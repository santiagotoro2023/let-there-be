import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apiError } from '@let-there-be/shared'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { Problem } from '../problem.ts'
import { origin, startTestServer, type TestServer } from '../testing/server.ts'
import { addRoute } from './route.ts'

let dir: string
let server: TestServer
let app: FastifyInstance

const own = { origin, 'x-requested-with': 'let-there-be' }

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  mkdirSync(join(dir, 'assets'))
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><meta property="csp-nonce" nonce="as-built" /><title>Let There Be</title>',
  )
  writeFileSync(join(dir, 'assets/main-abc.js'), 'export {}')
  server = await startTestServer({ web: dir })
  ;({ app } = server)
  addRoute(
    { app, core: server.core, strict: true },
    {
      method: 'POST',
      path: '/api/echo',
      log: false,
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
  )
})
afterEach(async () => {
  await server.close()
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
    expect(server.logged()).toContain('something with crash in it')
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
    expect(server.logged()).toContain('/api/nothing')
    expect(server.logged()).not.toContain('abcdef')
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
    ['the name without https', { ...own, origin: origin.replace('https', 'http') }],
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
  it.each(['/api/nothing', '/healthz', '/assets/main-abc.js'])('are on %s', async (url) => {
    const { headers } = await app.inject({ url, headers: { host: new URL(origin).host } })
    expect(headers['content-security-policy']).toBe(
      "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; frame-src 'none'",
    )
    expect(headers['referrer-policy']).toBe('no-referrer')
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['cross-origin-opener-policy']).toBe('same-origin')
    expect(headers['strict-transport-security']).toBe('max-age=31536000')
  })

  it('let in the styles of libraries only by a number that is new for every page', async () => {
    const seen = new Set<string>()
    for (const url of ['/', '/', '/a/proxmox']) {
      const { headers, body } = await app.inject({ url, headers: { accept: 'text/html' } })
      const policy = String(headers['content-security-policy'])
      const nonce = /style-src 'self' 'nonce-([^']+)';/.exec(policy)?.[1] ?? ''
      expect(Buffer.from(nonce, 'base64')).toHaveLength(16)
      expect(policy).toContain("script-src 'self';")
      expect(policy).not.toContain('unsafe')
      expect(body).toContain(`<meta property="csp-nonce" nonce="${nonce}" />`)
      seen.add(nonce)
    }
    expect(seen.size).toBe(3)
    expect((await app.inject('/index.html')).statusCode).toBe(404)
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
    expect(headers['cache-control']).toBe('no-store')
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
    server.core.db.$client.close()
    const ill = await app.inject('/healthz')
    expect([ill.statusCode, ill.body]).toEqual([503, ''])
  })
})

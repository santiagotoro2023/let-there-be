import { X509Certificate } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer as createPlain, type RequestListener, type Server } from 'node:http'
import { createServer } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getCACertificates, setDefaultCACertificates } from 'node:tls'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { certificateFor } from '../http/certificate.ts'
import { Http, isForbiddenAddress, lookAtCertificate, type HttpOptions } from './http.ts'

let dir: string
let secure: Server
let other: Server
let plain: Server
let fingerprint: string
let second: Buffer
let own = ''
let requests: string[] = []
let closed = 0

const urlOf = (server: Server, scheme = 'https') =>
  new URL(`${scheme}://localhost:${String((server.address() as AddressInfo).port)}`)
const listen = (server: Server) =>
  new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))

const answer: RequestListener = (request, reply) => {
  requests.push(request.url ?? '')
  if (request.url === '/huge') {
    const part = Buffer.alloc(1024 * 1024)
    for (let count = 0; count < 12; count++) reply.write(part)
    reply.end()
  } else if (['/packed', '/bomb', '/torn'].includes(request.url ?? '')) {
    const large = request.url === '/bomb' ? Buffer.alloc(12 * 1024 * 1024) : 'a log'
    const packed = gzipSync(large)
    reply.writeHead(200, { 'content-encoding': 'gzip' })
    reply.end(request.url === '/torn' ? packed.subarray(0, 12) : packed)
  } else if (request.url === '/lines') {
    // Cut in the middle of a line, and of the two bytes of a letter.
    const whole = Buffer.from('{"a":"Tür"}\n\n{"b":2}\n{"c":3}')
    const cut = whole.indexOf(0xc3) + 1
    reply.write(whole.subarray(0, cut))
    setTimeout(() => reply.end(whole.subarray(cut)), 20)
  } else if (request.url === '/endless') {
    const timer = setInterval(() => reply.write('more\n'), 5)
    reply.on('close', () => {
      clearInterval(timer)
      closed += 1
    })
  } else if (request.url === '/broken') {
    reply.write('first\n')
    setTimeout(() => reply.destroy(), 20)
  } else if (request.url === '/refused') reply.writeHead(404).end('{"error":"none"}')
  else if (request.url === '/moved') reply.writeHead(302, { location: '/here' }).end()
  else if (request.url === '/away') {
    reply.writeHead(302, { location: 'https://evil.example/' }).end()
  } else if (request.url === '/circle') reply.writeHead(302, { location: '/circle' }).end()
  else reply.end(`${request.method ?? ''} ${request.url ?? ''}`)
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  const first = await certificateFor('localhost', join(dir, 'first'))
  secure = createServer(first, answer)
  const another = await certificateFor('localhost', join(dir, 'other'))
  other = createServer(another, answer)
  second = another.cert
  own = first.cert.toString()
  plain = createPlain(answer)
  await Promise.all([secure, other, plain].map(listen))
  fingerprint = new X509Certificate(first.cert).fingerprint256
})
afterAll(() => {
  for (const server of [secure, other, plain]) server.close()
  rmSync(dir, { recursive: true })
})

async function send(options: Partial<HttpOptions>, path = '/here', method = 'GET') {
  requests = []
  const http = new Http({ base: urlOf(secure), allowLocal: true, ...options })
  try {
    const { status, body } = await http.send(path, { method })
    return `${String(status)} ${body.toString()}`
  } catch (error) {
    return (error as { body: { code: string } }).body
  } finally {
    await http.close()
  }
}

describe('SECURITY 8: a certificate', () => {
  it('that nobody vouches for is refused, and nothing is sent', async () => {
    expect(await send({})).toEqual({ code: 'certificate_unknown' })
    expect(requests).toEqual([])
  })

  it('that was confirmed is accepted', async () => {
    expect(await lookAtCertificate(urlOf(secure), true)).toMatchObject({
      ...{ fingerprint, trusted: false },
    })
    expect(await send({ fingerprint })).toBe('200 GET /here')
  })

  it('counts as good only from a known authority and for the right name', async () => {
    const known = getCACertificates('default')
    const seen = () => lookAtCertificate(urlOf(secure), true)
    try {
      setDefaultCACertificates([...known, own])
      expect((await seen()).trusted).toBe(true)
      // By its number, which the certificate does not name.
      const { address, family } = secure.address() as AddressInfo
      const byNumber = urlOf(secure)
      byNumber.hostname = family === 'IPv6' ? `[${address}]` : address
      expect((await lookAtCertificate(byNumber, true)).trusted).toBe(false)
    } finally {
      setDefaultCACertificates(known)
    }
    expect((await seen()).trusted).toBe(false)
  })

  it('that changed stops the call before the first byte', async () => {
    expect(await send({ fingerprint, base: urlOf(other) })).toEqual({ code: 'certificate_changed' })
    expect(requests).toEqual([])
  })

  it('that a service has just been given counts beside the old one, for a short time only', async () => {
    const [now, next] = [fingerprint, new X509Certificate(second).fingerprint256]
    const until = Date.now() + 60_000
    const changing = { fingerprint: next, former: { fingerprint: now, until } }
    expect(await send(changing)).toBe('200 GET /here')
    expect(await send({ ...changing, base: urlOf(other) })).toBe('200 GET /here')
    const over = { fingerprint: next, former: { fingerprint: now, until: Date.now() - 1 } }
    expect(await send(over)).toEqual({ code: 'certificate_changed' })
    expect(requests).toEqual([])
    const neither = { fingerprint: next.replaceAll('A', 'B'), former: { fingerprint: 'AA', until } }
    expect(await send(neither)).toEqual({ code: 'certificate_changed' })
  })

  it('is compared on every new connection', async () => {
    const http = new Http({ base: urlOf(secure), allowLocal: true, fingerprint })
    await http.send('/here')
    const { port } = urlOf(secure)
    secure.closeAllConnections()
    await new Promise((resolve) => secure.close(resolve))
    const impostor = createServer(await certificateFor('localhost', join(dir, 'other')), answer)
    await new Promise<void>((resolve) => impostor.listen(Number(port), 'localhost', resolve))
    requests = []
    await expect(http.send('/here')).rejects.toMatchObject({
      body: { code: 'certificate_changed' },
    })
    expect(requests).toEqual([])
    await http.close()
    impostor.closeAllConnections()
    await new Promise((resolve) => impostor.close(resolve))
    await listen(secure)
  })
})

describe('SECURITY 8: addresses', () => {
  it.each([
    ...['127.0.0.1', '127.8.8.8', '0.0.0.0', '169.254.169.254', '100.100.100.200', '224.0.0.1'],
    ...['::1', '::', 'fe80::1', '::ffff:127.0.0.1', 'fd00:ec2::254', '64:ff9b::7f00:1'],
  ])('%s is forbidden', (address) => {
    expect(isForbiddenAddress(address)).toBe(true)
  })

  it.each(['10.0.0.5', '192.168.1.2', '203.0.113.9', 'fd12::5', '2001:db8::1'])(
    '%s is fine',
    (address) => {
      expect(isForbiddenAddress(address)).toBe(false)
    },
  )

  it('are checked after the name was looked up, and also when there is no name', async () => {
    const base = urlOf(plain, 'http')
    expect(await send({ base })).toBe('200 GET /here')
    expect(await send({ base, allowLocal: false })).toEqual({ code: 'unreachable' })
    for (const host of ['127.0.0.1', '[::1]', '0.0.0.0']) {
      const direct = new URL(`http://${host}:${base.port}`)
      expect(await send({ base: direct, allowLocal: false })).toEqual({ code: 'unreachable' })
    }
    expect(requests).toEqual([])
    await expect(lookAtCertificate(urlOf(secure))).rejects.toMatchObject({
      body: { code: 'unreachable' },
    })
  })

  it('other than the own one are never called', async () => {
    const base = urlOf(plain, 'http')
    const wrong = { code: 'unreachable', detail: 'other_host' }
    expect(await send({ base }, 'http://evil.example/')).toEqual(wrong)
    expect(await send({ base }, '//evil.example/')).toEqual(wrong)
    expect(await send({ base }, '/away')).toEqual(wrong)
  })
})

describe('a stream', () => {
  const open = (options: Partial<HttpOptions> = {}) =>
    new Http({ base: urlOf(plain, 'http'), allowLocal: true, ...options })
  const all = async (lines: AsyncIterable<string>) => {
    const found = []
    for await (const line of lines) found.push(line)
    return found
  }

  it('comes in whole lines, wherever the parts were cut', async () => {
    const http = open()
    const { status, lines } = await http.stream('/lines')
    expect(status).toBe(200)
    expect(await all(lines)).toEqual(['{"a":"Tür"}', '{"b":2}', '{"c":3}'])
    const refused = await http.stream('/refused')
    expect([refused.status, await all(refused.lines)]).toEqual([404, ['{"error":"none"}']])
    await http.close()
  })

  it('ends on the other side as soon as nobody reads it any more', async () => {
    const http = open()
    closed = 0
    const { lines } = await http.stream('/endless')
    for await (const line of lines) {
      expect(line).toBe('more')
      break
    }
    await expect.poll(() => closed).toBe(1)

    const stop = new AbortController()
    const second = await http.stream('/endless', { signal: stop.signal })
    const reading = all(second.lines)
    stop.abort()
    await expect(reading).rejects.toThrow()
    await expect.poll(() => closed).toBe(2)

    const third = await http.stream('/endless')
    const left = all(third.lines)
    const refused = expect(left).rejects.toThrow()
    await http.close()
    await refused
    await expect.poll(() => closed).toBe(3)
  })

  it('that breaks off is a problem, not an end', async () => {
    const http = open()
    const { lines } = await http.stream('/broken')
    await expect(all(lines)).rejects.toMatchObject({ body: { code: 'unreachable' } })
    await http.close()
  })

  it('obeys the same rules: one host, no redirects, a confirmed certificate', async () => {
    const http = open()
    await expect(http.stream('https://evil.example/')).rejects.toMatchObject({
      body: { code: 'unreachable', detail: 'other_host' },
    })
    expect((await http.stream('/moved')).status).toBe(302)
    await http.close()

    const strange = open({ base: urlOf(secure) })
    requests = []
    await expect(strange.stream('/lines')).rejects.toMatchObject({
      body: { code: 'certificate_unknown' },
    })
    expect(requests).toEqual([])
    await strange.close()
    const known = open({ base: urlOf(secure), fingerprint })
    expect(await all((await known.stream('/lines')).lines)).toHaveLength(3)
    await known.close()
  })
})

describe('SECURITY 8: answers', () => {
  it('may lead to another place on the same host, but not in circles', async () => {
    const base = urlOf(plain, 'http')
    expect(await send({ base }, '/moved')).toBe('200 GET /here')
    expect(await send({ base }, '/circle')).toEqual({ code: 'unreachable', detail: 'redirects' })
    // Something that changes things is never repeated elsewhere.
    expect(await send({ base }, '/moved', 'POST')).toBe('302 ')
  })

  it('of more than 10 MB are cut off', async () => {
    const base = urlOf(plain, 'http')
    expect(await send({ base }, '/huge')).toEqual({ code: 'unreachable', detail: 'size' })
  })

  it('that come packed are unpacked, but never to more than that', async () => {
    const base = urlOf(plain, 'http')
    expect(await send({ base }, '/packed')).toBe('200 a log')
    expect(await send({ base }, '/bomb')).toEqual({ code: 'unreachable', detail: 'size' })
    expect(await send({ base }, '/torn')).toEqual({ code: 'unreachable' })
  })
})

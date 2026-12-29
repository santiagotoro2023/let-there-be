import { X509Certificate } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer as createPlain, type RequestListener, type Server } from 'node:http'
import { createServer } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getCACertificates, setDefaultCACertificates } from 'node:tls'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { certificateFor } from '../http/certificate.ts'
import { Http, isForbiddenAddress, lookAtCertificate, type HttpOptions } from './http.ts'

let dir: string
let secure: Server
let other: Server
let plain: Server
let fingerprint: string
let own = ''
let requests: string[] = []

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
  } else if (request.url === '/moved') reply.writeHead(302, { location: '/here' }).end()
  else if (request.url === '/away') {
    reply.writeHead(302, { location: 'https://evil.example/' }).end()
  } else if (request.url === '/circle') reply.writeHead(302, { location: '/circle' }).end()
  else reply.end(`${request.method ?? ''} ${request.url ?? ''}`)
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
  const first = await certificateFor('localhost', join(dir, 'first'))
  secure = createServer(first, answer)
  other = createServer(await certificateFor('localhost', join(dir, 'other')), answer)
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
})

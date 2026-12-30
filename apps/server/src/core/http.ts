import { createHash, X509Certificate } from 'node:crypto'
import { Readable } from 'node:stream'
import { lookup } from 'node:dns'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { connect as connectTls, type TLSSocket } from 'node:tls'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { Agent, buildConnector, request, WebSocket } from 'undici'
import { hide, isSecret } from '../log.ts'
import { Problem } from '../problem.ts'
import { plainAddress } from './zones.ts'

/** docs/SECURITY.md section 8. */
const connectTimeout = 5000
const answerTimeout = 15_000
const largestAnswer = 10 * 1024 * 1024
const mostRedirects = 3
const unpack = promisify(gunzip)
/** How long a stream may say nothing. Loading a large model from a slow disk takes minutes. */
const longestSilence = 15 * 60_000

const forbidden = new BlockList()
for (const [start, bits] of [
  // This machine itself.
  ['0.0.0.0', 8],
  ['127.0.0.0', 8],
  // Only on this cable. Clouds answer there with the keys of the machine.
  ['169.254.0.0', 16],
  ['100.100.100.200', 32],
  // To many at once.
  ['224.0.0.0', 4],
  ['255.255.255.255', 32],
] as const) {
  forbidden.addSubnet(start, bits, 'ipv4')
}
for (const [start, bits] of [
  ['::', 128],
  ['::1', 128],
  ['fe80::', 10],
  ['fd00:ec2::254', 128],
  ['ff00::', 8],
  // IPv4 addresses in another dress, which would get past the list above.
  ['64:ff9b::', 96],
  ['2002::', 16],
] as const) {
  forbidden.addSubnet(start, bits, 'ipv6')
}

export const isForbiddenAddress = (address: string): boolean => {
  const plain = plainAddress(address)
  return forbidden.check(plain, isIP(plain) === 6 ? 'ipv6' : 'ipv4')
}

class CertificateChanged extends Error {
  override name = 'CertificateChanged'
}
class ForbiddenAddress extends Error {
  override name = 'ForbiddenAddress'
}

/** Checks the address that is really used, on every connection: a name can change its target. */
const carefulLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) {
      callback(error, [])
      return
    }
    const [first] = found
    if (!first || found.some(({ address }) => isForbiddenAddress(address))) {
      callback(new ForbiddenAddress(`${hostname} leads to a forbidden address`), [])
    } else if (options.all) callback(null, found)
    else callback(null, first.address, first.family)
  })
}

export interface HttpOptions {
  /** Every request goes there. */
  base: URL
  /** SHA-256 of the one certificate an admin has confirmed. Then no other one counts. */
  fingerprint?: string | undefined
  /**
   * The one before it, which counts until this time (milliseconds since 1970). A service that has just
   * been given a new certificate shows both for some seconds.
   */
  former?: { fingerprint: string; until: number } | undefined
  /** Fakes and tests run on this machine. Never on in an installation. */
  allowLocal?: boolean
  /** A sign-in provider may keep parts of itself at other names. Everything else stays at `base`. */
  otherHosts?: boolean
}

export interface HttpRequest {
  /** It works for a while before it says anything. */
  slow?: boolean
  method?: string
  headers?: Record<string, string>
  /** A stream goes on for as long as it moves. It needs `content-length`. */
  body?: string | Uint8Array | Readable
  signal?: AbortSignal
}

export interface HttpAnswer {
  status: number
  headers: Record<string, string>
  body: Buffer
}

/** An answer that comes line by line, for as long as it takes. */
export interface HttpLines {
  status: number
  headers: Record<string, string>
  /** Without empty ones. Leaving the loop ends the connection. */
  lines: AsyncGenerator<string, void, undefined>
}

/** Bytes in both directions, for as long as both want. */
export interface Channel {
  send: (data: Uint8Array) => void
  /** What came before somebody listened is not lost. */
  listen: (to: { data: (part: Uint8Array) => void; end: () => void }) => void
  close: () => void
}

/** More than that waiting for a listener is not a console any more. */
const mostUnheard = 1024 * 1024

function channelOf(socket: WebSocket): Channel {
  let listener: Parameters<Channel['listen']>[0] | undefined
  let early: Uint8Array[] = []
  let size = 0
  let isOver = false
  socket.addEventListener('message', ({ data }) => {
    const part = data instanceof ArrayBuffer ? new Uint8Array(data) : Buffer.from(String(data))
    if (listener) {
      listener.data(part)
      return
    }
    early.push(part)
    size += part.length
    if (size > mostUnheard) socket.close()
  })
  socket.addEventListener('close', () => {
    isOver = true
    listener?.end()
  })
  return {
    send: (data) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(data)
    },
    listen: (to) => {
      listener = to
      for (const part of early) to.data(part)
      early = []
      if (isOver) to.end()
    },
    close: () => {
      socket.close()
    },
  }
}

const bare = (hostname: string) => hostname.replaceAll(/[[\]]/g, '')

const certificateProblems =
  /^(?:DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_|CERT_|ERR_TLS_CERT|HOSTNAME_MISMATCH)/

function* causesOf(error: unknown): Generator<Error> {
  let now = error
  for (let depth = 0; now instanceof Error && depth < 5; depth++) {
    yield now
    now = now.cause
  }
}

function asProblem(error: unknown): Problem {
  if (error instanceof Problem) return error
  for (const cause of causesOf(error)) {
    const code = 'code' in cause && typeof cause.code === 'string' ? cause.code : ''
    if (cause instanceof CertificateChanged) return new Problem('certificate_changed')
    if (certificateProblems.test(code)) return new Problem('certificate_unknown')
    if (/TIMEOUT|ETIMEDOUT/.test(code) || cause.name === 'TimeoutError') {
      return new Problem('timeout')
    }
    if (code === 'UND_ERR_RES_EXCEEDED_MAX_SIZE' || code === 'ERR_BUFFER_TOO_LARGE')
      return new Problem('unreachable', { detail: 'size' })
  }
  return new Problem('unreachable', {}, { cause: error })
}

/** A service may repeat in its error message what it was sent. */
function keepSecret(headers: Record<string, string> = {}): void {
  for (const [name, value] of Object.entries(headers)) {
    if (isSecret(name)) hide(value.replace(/^\S+ /, ''))
  }
}

async function* linesOf(body: AsyncIterable<Uint8Array>): HttpLines['lines'] {
  // Neither lines nor letters end where the parts of an answer end.
  const decoder = new TextDecoder()
  let open = ''
  try {
    for await (const part of body) {
      const lines = (open + decoder.decode(part, { stream: true })).split('\n')
      open = lines.pop() ?? ''
      if (open.length > largestAnswer) throw new Problem('unreachable', { detail: 'size' })
      for (const line of lines) if (line.trim()) yield line
    }
  } catch (error) {
    throw asProblem(error)
  }
  open += decoder.decode()
  if (open.trim()) yield open
}

/** The only way out of this server. Connectors get one of these and never use `fetch`. */
export class Http {
  readonly #options: HttpOptions
  readonly #agent: Agent
  /** For streams, which may be long and may be silent. */
  readonly #patient: Agent

  constructor(options: HttpOptions) {
    this.#options = options
    const { base, fingerprint, former, allowLocal } = options
    const counts = (seen: string) =>
      seen === fingerprint || (seen === former?.fingerprint && Date.now() < former.until)
    const settings = {
      timeout: connectTimeout,
      // A resumed session may carry no certificate that could be compared.
      maxCachedSessions: 0,
      allowH2: false,
      ...(!allowLocal && { lookup: carefulLookup }),
    }
    const connect = buildConnector(settings)
    const connectPinned = buildConnector({ ...settings, rejectUnauthorized: false })
    const careful: buildConnector.connector = (target, callback) => {
      const host = bare(target.hostname)
      // Node looks up names only. An address in the settings is checked here.
      if (!allowLocal && isIP(host) && isForbiddenAddress(host)) {
        callback(new ForbiddenAddress(`${host} is a forbidden address`), null)
        return
      }
      const pinned =
        fingerprint !== undefined &&
        target.protocol === 'https:' &&
        host === bare(base.hostname) &&
        (target.port || '443') === (base.port || '443')
      if (!pinned) {
        connect(target, callback)
        return
      }
      connectPinned(target, (...result) => {
        const [error, socket] = result
        if (error) {
          callback(error, null)
          return
        }
        // Before the first byte is written.
        const { fingerprint256 } = (socket as TLSSocket).getPeerCertificate()
        if (counts(fingerprint256)) callback(null, socket)
        else {
          socket.destroy()
          callback(new CertificateChanged('another certificate than the confirmed one'), null)
        }
      })
    }
    this.#agent = new Agent({
      headersTimeout: answerTimeout,
      bodyTimeout: answerTimeout,
      maxResponseSize: largestAnswer,
      connect: careful,
    })
    this.#patient = new Agent({
      headersTimeout: longestSilence,
      bodyTimeout: longestSilence,
      connect: careful,
    })
  }

  /**
   * Reads an answer that comes line by line. Does not follow redirects.
   * @param to An address, or a path below `base`.
   */
  async stream(to: string | URL, request: HttpRequest = {}): Promise<HttpLines> {
    const { base } = this.#options
    const url = new URL(to, base)
    if (url.origin !== base.origin) throw new Problem('unreachable', { detail: 'other_host' })
    const { status, headers, body } = await this.#request(this.#patient, url, request)
    return { status, headers, lines: linesOf(body) }
  }

  /** @param to An address, or a path below `base`. Follows redirects only for reading. */
  async send(to: string | URL, { method = 'GET', ...rest }: HttpRequest = {}): Promise<HttpAnswer> {
    const { base, otherHosts = false } = this.#options
    let url = new URL(to, base)
    for (let turn = 0; turn <= mostRedirects; turn++) {
      if (url.origin !== base.origin && !(otherHosts && url.protocol === 'https:')) {
        throw new Problem('unreachable', { detail: 'other_host' })
      }
      const answer = await this.#once(url, { method, ...rest })
      const { location } = answer.headers
      const moved = [301, 302, 303, 307, 308].includes(answer.status) && location !== undefined
      if (!moved || method !== 'GET') return answer
      const next = new URL(location, url)
      if (next.origin !== url.origin) throw new Problem('unreachable', { detail: 'other_host' })
      url = next
    }
    throw new Problem('unreachable', { detail: 'redirects' })
  }

  /** A WebSocket below `base`, with the same certificate and the same care as everything else. */
  async channel(
    to: string | URL,
    { headers = {}, protocol }: { headers?: Record<string, string>; protocol?: string } = {},
  ): Promise<Channel> {
    const { base } = this.#options
    const url = new URL(to, base)
    if (url.origin !== base.origin) throw new Problem('unreachable', { detail: 'other_host' })
    keepSecret(headers)
    const socket = new WebSocket(url, {
      ...{ dispatcher: this.#patient, headers },
      ...(protocol !== undefined && { protocols: [protocol] }),
    })
    socket.binaryType = 'arraybuffer'
    // Before it is open: the first bytes come right behind.
    const channel = channelOf(socket)
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Problem('timeout'))
        socket.close()
      }, connectTimeout + answerTimeout)
      socket.addEventListener('open', () => {
        clearTimeout(timer)
        resolve()
      })
      socket.addEventListener('error', ({ error }) => {
        clearTimeout(timer)
        reject(asProblem(error))
      })
    })
    return channel
  }

  async #once(url: URL, request: HttpRequest): Promise<HttpAnswer> {
    const signal = request.signal ?? AbortSignal.timeout(connectTimeout + answerTimeout)
    const isSlow = request.slow === true || request.body instanceof Readable
    const agent = isSlow ? this.#patient : this.#agent
    const { body, ...answer } = await this.#request(agent, url, { ...request, signal })
    try {
      const raw = Buffer.from(await body.arrayBuffer())
      // We never ask for it, but Proxmox sends its journal packed all the same.
      const isPacked = answer.headers['content-encoding'] === 'gzip' && raw.length > 0
      return {
        ...answer,
        body: isPacked ? await unpack(raw, { maxOutputLength: largestAnswer }) : raw,
      }
    } catch (error) {
      throw asProblem(error)
    }
  }

  async #request(dispatcher: Agent, url: URL, { method = 'GET', ...rest }: HttpRequest) {
    const { headers, body, signal } = rest
    keepSecret(headers)
    try {
      const answer = await request(url, {
        method: method,
        // Unpacking could turn a small answer into an endless one.
        headers: { ...headers, 'accept-encoding': 'identity' },
        dispatcher,
        ...(signal && { signal }),
        ...(body !== undefined && { body }),
      })
      return {
        status: answer.statusCode,
        headers: Object.fromEntries(
          Object.entries(answer.headers).map(([name, value]) => [name, String(value ?? '')]),
        ),
        body: answer.body,
      }
    } catch (error) {
      throw asProblem(error)
    }
  }

  /** Lets ordinary calls end. A stream would never, so it is cut off. */
  close = async (): Promise<void> => {
    await Promise.all([this.#agent.close(), this.#patient.destroy()])
  }
}

export interface SeenCertificate {
  fingerprint: string
  subject: string
  validTo: string
  /** SHA-256 of its public key, as curl's `--pinnedpubkey` wants it. */
  key: string
  /** A known authority vouches for it, for this name, today. */
  trusted: boolean
}

/** Only looks at the certificate, so that an admin can compare and confirm it. Sends nothing. */
export function lookAtCertificate(base: URL, allowLocal = false): Promise<SeenCertificate> {
  return new Promise((resolve, reject) => {
    const host = bare(base.hostname)
    if (!allowLocal && isIP(host) && isForbiddenAddress(host)) {
      reject(new Problem('unreachable'))
      return
    }
    const socket = connectTls({
      host,
      port: Number(base.port || 443),
      rejectUnauthorized: false,
      timeout: connectTimeout,
      ...(isIP(host) === 0 && { servername: host }),
      ...(!allowLocal && { lookup: carefulLookup }),
    })
    socket.once('secureConnect', () => {
      const { fingerprint256, subject, valid_to, raw } = socket.getPeerCertificate()
      const key = new X509Certificate(raw).publicKey.export({ type: 'spki', format: 'der' })
      const trusted = socket.authorized
      socket.destroy()
      const name = subject.CN
      resolve({
        fingerprint: fingerprint256,
        subject: Array.isArray(name) ? name.join(', ') : (name ?? ''),
        validTo: new Date(valid_to).toISOString(),
        key: `sha256//${createHash('sha256').update(key).digest('base64')}`,
        trusted,
      })
    })
    socket.once('timeout', () => {
      socket.destroy()
      reject(new Problem('timeout'))
    })
    socket.once('error', (error) => {
      reject(asProblem(error))
    })
  })
}

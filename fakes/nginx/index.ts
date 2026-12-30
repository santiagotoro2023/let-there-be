import { createHash, randomUUID, X509Certificate } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { posix } from 'node:path'
import app from '../../package.json' with { type: 'json' }

/**
 * Our agent on a machine with NGINX, without an NGINX (docs/AGENT.md). It answers as agent/nginx.go does.
 * The same tests run against it and against the real one. It knows just enough of NGINX's language for
 * what those tests write.
 */

interface File {
  text: string | null
  link: string
}
interface Draft {
  files: { path: string; digest: string; text?: string; link: string }[]
}
interface Change {
  id: string
  at: string
  state: string
  files: { path: string; before: File | undefined; after: File | undefined }[]
}

interface Certificate {
  name: string
  chain: string
  key: string
  how: string
  names: string[]
  issuer: string
  from: string
  until: string
  sites: string[]
  problem: string
  tried: string
}
interface Way {
  authority: string
  root: string
  email: string
  provider: string
  values: Record<string, string>
  resolvers: string[]
  wait: number
}
interface Job {
  name: string
  state: string
  lines: string[]
}

export interface FakeNginx {
  address: URL
  secret: string
  files: Map<string, File>
  running: boolean
  /** How long a change waits for an answer. */
  countdownMs: number
  certificates: Certificate[]
  way: Way | null
  /** What the authority has against the next certificate. */
  refuses: string
  /** False: as Debian builds it, without the module for ports. */
  canStream: boolean
  /** Addresses behind it that do not answer, for example `http://10.0.0.20:8000`. */
  silent: Set<string>
  close: () => Promise<void>
}

class Refusal extends Error {
  readonly status: number
  readonly body: { code: string; detail?: string }
  constructor(status: number, code: string, detail?: string) {
    super(code)
    this.status = status
    this.body = { code, ...(detail && { detail }) }
  }
}

const conf = '/etc/nginx/nginx.conf'
const byHand = `server {
    listen 80;
    server_name wiki.example.ch;
    access_log /var/log/nginx/wiki.log;

    location / {
        proxy_pass http://10.0.0.30:3000;
    }
}
`
const start = (folder: string): [string, File][] =>
  Object.entries({
    [conf]: `user nginx;\nevents {\n}\nhttp {\n    include /etc/nginx/${folder};\n}\n`,
    '/etc/nginx/conf.d/wiki.conf': byHand,
  }).map(([path, text]) => [path, { text, link: '' }])

interface Line {
  words: string[]
  at: number
  block?: Line[]
}
class Fault extends Error {
  readonly line: number
  constructor(text: string, line: number) {
    super(text)
    this.line = line
  }
}
const known =
  /^(user|events|http|stream|server|include|listen|server_name|http2|return|location|map|default|''|proxy_\w+|ssl_\w+|client_max_body_size|access_log|error_log|allow|deny|add_header|root|index)$/

function parse(text: string): Line[] {
  const tokens = [...text.matchAll(/#[^\n]*|"(?:[^"\\]|\\.)*"|'[^']*'|[{};]|[^\s{};"']+/g)]
    .filter(([word]) => !word.startsWith('#'))
    .map((found) => ({
      word: found[0],
      line: text.slice(0, found.index).split('\n').length,
    }))
  let next = 0
  const block = (inside: boolean): Line[] => {
    const lines: Line[] = []
    let words: string[] = []
    for (;;) {
      const token = tokens[next++]
      const last = text.trimEnd().split('\n').length
      if (!token) {
        if (inside || words.length > 0) {
          throw new Fault('unexpected end of file, expecting "}"', last)
        }
        return lines
      }
      const { word, line } = token
      if (word === '}') {
        if (!inside || words.length > 0) throw new Fault('unexpected "}"', line)
        return lines
      }
      if (word !== ';' && word !== '{') {
        words.push(word)
        continue
      }
      const [name = ''] = words
      if (!known.test(name)) throw new Fault(`unknown directive "${name}"`, line)
      lines.push({ words, at: line, ...(word === '{' && { block: block(true) }) })
      words = []
    }
  }
  return block(false)
}

const digestOf = (file: File | undefined) =>
  file
    ? createHash('sha256')
        .update(file.link ? `link:${file.link}` : (file.text ?? ''))
        .digest('hex')
    : ''

/** @param asDebian With `sites-available` and links in `sites-enabled`. */
export async function startNginx({ asDebian = false } = {}): Promise<FakeNginx> {
  const secret = 'the-secret-of-the-agent'
  const pattern = asDebian ? 'sites-enabled/*' : 'conf.d/*.conf'
  let waiting: { change: Change; until: Date; timer: NodeJS.Timeout } | undefined
  const changes: Change[] = []

  const read = () => {
    /** What `stream` in the main file brings in. */
    const ports: string[] = []
    const streams: { listen: string[]; targets: string[]; file: string; line: number }[] = []
    const active = [...fake.files.keys()].filter((path) =>
      asDebian
        ? path.startsWith('/etc/nginx/sites-enabled/')
        : /\/conf\.d\/[^/]+\.conf$/.test(path),
    )
    const places = [{ block: 'http', pattern: `/etc/nginx/${pattern}` }]
    const sites = []
    const sayings = []
    for (const path of [conf, ...active.sort()]) {
      const file = fake.files.get(path)
      const real = file?.link ? posix.resolve(posix.dirname(path), file.link) : path
      const text = fake.files.get(real)?.text
      try {
        if (text == null)
          throw new Fault(`open() "${path}" failed (2: No such file or directory)`, 0)
        for (const { words, block = [], at } of parse(text)) {
          if (words[0] === 'stream') {
            if (!fake.canStream) throw new Fault('unknown directive "stream"', at)
            for (const { words: line } of block) {
              if (line[0] !== 'include' || !line[1]) continue
              places.push({ block: 'stream', pattern: line[1] })
              const included = fake.files.get(line[1])?.text
              if (included == null) {
                throw new Fault(`open() "${line[1]}" failed (2: No such file or directory)`, at)
              }
              ports.push(line[1])
              for (const { words: name, block: inside = [], at: from } of parse(included)) {
                if (name[0] !== 'server') continue
                const all = (wanted: string) =>
                  inside
                    .filter(({ words }) => words[0] === wanted)
                    .map(({ words }) => words.slice(1))
                const listen = all('listen').map((one) => one.join(' '))
                const scheme = listen.some((one) => one.includes(' udp')) ? 'udp' : 'tcp'
                streams.push({
                  ...{ listen, file: line[1], line: from },
                  targets: all('proxy_pass').map(([target = '']) => `${scheme}://${target}`),
                })
              }
            }
          }
          if (words[0] !== 'server') continue
          const all = (name: string, from = block): string[][] =>
            from.flatMap((one) => [
              ...(one.words[0] === name ? [one.words.slice(1)] : []),
              ...(one.words[0] === 'location' ? all(name, one.block ?? []) : []),
            ])
          const one = (name: string) => all(name)[0]?.[0]?.replaceAll('"', '') ?? ''
          const sendsOn = all('return')[0]?.[1] ?? ''
          sites.push({
            ...{ names: all('server_name').flat(), listen: all('listen').map((l) => l.join(' ')) },
            ...{ certificate: one('ssl_certificate'), targets: all('proxy_pass').flat() },
            root: block.find(({ words: [name] }) => name === 'root')?.words[1] ?? '',
            ...{ redirect: sendsOn, file: path, line: at },
            accessLog: one('access_log') || '/var/log/nginx/access.log',
            errorLog: one('error_log') || '/var/log/nginx/error.log',
          })
        }
      } catch (error) {
        if (!(error instanceof Fault)) throw error
        sayings.push({ level: 'emerg', text: error.message, file: path, line: error.line })
      }
    }
    return { active: [conf, ...active, ...ports], sites, sayings, streams, places }
  }

  /** Writes a draft and says how to take it back. */
  const write = ({ files }: Draft): Change => {
    if (files.length === 0) throw new Refusal(400, 'invalid', 'files')
    const steps = files.map(({ path, digest, text, link }) => {
      if (!path.startsWith('/etc/nginx/') || path.includes('..')) {
        throw new Refusal(400, 'invalid', 'path')
      }
      const before = fake.files.get(path)
      if (digestOf(before) !== digest) throw new Refusal(409, 'conflict', 'file_changed')
      if (text !== undefined && before?.link) throw new Refusal(400, 'invalid', 'link')
      if (text !== undefined && /^\s*(load_module|perl\w*|js_import)\b/m.test(text)) {
        throw new Refusal(422, 'refused', 'load_module')
      }
      const gone = text === undefined && !link
      return { path, before, after: gone ? undefined : { text: text ?? null, link } }
    })
    for (const { path, after } of steps) put(path, after)
    return {
      id: randomUUID().replaceAll('-', ''),
      at: new Date().toISOString(),
      state: 'open',
      files: steps,
    }
  }
  const put = (path: string, file: File | undefined) => {
    if (file) fake.files.set(path, file)
    else fake.files.delete(path)
  }
  const back = ({ files }: Change) => {
    for (const { path, before } of files) put(path, before)
  }
  const nothingWaits = () => {
    if (waiting) throw new Refusal(409, 'conflict', 'change_waiting')
  }
  const end = (state: 'kept' | 'undone') => {
    if (!waiting) return
    clearTimeout(waiting.timer)
    waiting.change.state = state
    if (state === 'undone') back(waiting.change)
    waiting = undefined
  }

  const jobs = new Map<string, Job>()
  const served = '/etc/nginx/let-there-be/certificates'
  const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
  /** Says what the real one says, only faster. */
  const get = ({ name, names, how }: Pick<Certificate, 'name' | 'names' | 'how'>) => {
    if (!fake.way || (how === 'dns' && !fake.way.provider))
      throw new Refusal(409, 'conflict', 'no_way')
    const id = randomUUID().replaceAll('-', '').slice(0, 16)
    const now: Job = { name, state: 'running', lines: ['Registering the account.'] }
    jobs.set(id, now)
    setTimeout(() => {
      if (now.state !== 'running') return
      const before = fake.certificates.find((one) => one.name === name)
      if (fake.refuses) {
        now.lines.push(fake.refuses)
        now.state = 'failed'
        if (before) before.problem = fake.refuses
        return
      }
      now.lines.push(`Server responded with a certificate. ${names.join(', ')}`)
      keep({ name, names, how, issuer: "Let's Encrypt E7", until: later(90) })
      now.state = 'done'
    }, 300)
    return { id }
  }
  const keep = (one: Pick<Certificate, 'name' | 'names' | 'how' | 'issuer' | 'until'>) => {
    const { name } = one
    const [chain, key] = [`${served}/${name}/fullchain.pem`, `${served}/${name}/privkey.pem`]
    fake.certificates = [
      ...fake.certificates.filter((other) => other.name !== name),
      { ...one, chain, key, from: later(0), sites: [], problem: '', tried: later(0) },
    ]
    fake.files.set(chain, { text: '-----BEGIN CERTIFICATE-----\n', link: '' })
    fake.files.set(key, { text: '-----BEGIN PRIVATE KEY-----\n', link: '' })
  }
  const withSites = (one: Certificate) => ({
    ...one,
    sites: read()
      .sites.filter(({ certificate }) => certificate === one.chain)
      .map(({ names }) => names[0] ?? 'localhost'),
  })
  const certified = (method: string, name: string, deed: string, body: unknown): unknown => {
    const one = fake.certificates.find((other) => other.name === name)
    if (method === 'GET') {
      const { values = {}, ...way } = fake.way ?? {}
      return {
        certificates: fake.certificates.map(withSites),
        way: fake.way ? { ...way, given: Object.keys(values).sort() } : null,
        running: [...jobs.values()].find(({ state }) => state === 'running')?.name ?? null,
      }
    }
    if (name === 'way') {
      const next = body as Way
      const before = fake.way?.provider === next.provider ? fake.way.values : {}
      const values = Object.entries({ ...before, ...next.values }).filter(([, value]) => value)
      fake.way = { ...next, values: Object.fromEntries(values) }
      return {}
    }
    if (method === 'POST' && !name) return get(body as Certificate)
    if (method === 'PUT') {
      const { chain, key } = body as { chain: string; key: string }
      let found
      try {
        found = new X509Certificate(chain)
      } catch {
        throw new Refusal(400, 'invalid', 'certificate')
      }
      if (!key.includes('PRIVATE KEY')) throw new Refusal(400, 'invalid', 'certificate_key')
      if (one && one.how !== 'brought') throw new Refusal(409, 'conflict', 'certificate_there')
      const names = (found.subjectAltName ?? '').split(', ').map((all) => all.replace('DNS:', ''))
      keep({ name, names, how: 'brought', issuer: found.issuer, until: later(365) })
      return {}
    }
    if (!one) throw new Refusal(404, 'not_found')
    if (deed === 'renew') return get(one)
    if (withSites(one).sites.length > 0) throw new Refusal(409, 'conflict', 'certificate_used')
    fake.certificates = fake.certificates.filter((other) => other !== one)
    fake.files.delete(one.chain)
    fake.files.delete(one.key)
    return {}
  }

  const answer = (method: string, url: URL, body: unknown): unknown => {
    const [, about] = /^\/v1\/nginx\/certificates\/?(.*)$/.exec(url.pathname) ?? []
    if (about !== undefined) {
      const [name = '', deed = ''] = about.split('/')
      return certified(method, name, deed, body)
    }
    const [, wanted = ''] = /^\/v1\/nginx\/jobs\/(\w+)$/.exec(url.pathname) ?? []
    if (wanted) {
      const found = jobs.get(wanted)
      if (!found) throw new Refusal(404, 'not_found')
      if (method === 'DELETE') found.state = 'failed'
      return { id: wanted, ...found }
    }
    const path = url.pathname.replace('/v1/', '')
    const [, own = '', deed = ''] = /^(?:nginx\/)?changes\/([^/]+)(?:\/(\w+))?$/.exec(path) ?? []
    const place = own ? path.replace(own, '*') : path
    switch (`${method} ${place}`) {
      case 'GET status':
        return { version: app.version, modules: ['nginx'], machine: 'gateway' }
      case 'GET nginx': {
        const { active, sites, sayings, streams, places } = read()
        return {
          ...{ streams, canStream: fake.canStream },
          ...{
            version: '1.30.9',
            running: fake.running,
            container: '',
            folder: '/etc/nginx',
            conf,
          },
          ...{ ipv6: true, places, sites },
          files: [...fake.files].map(([at, file]) => ({
            ...{ path: at, digest: digestOf(file), size: file.text?.length ?? 0, link: file.link },
            active: active.includes(at),
            secret: file.text?.includes('PRIVATE KEY') ?? false,
            text: file.text?.includes('PRIVATE KEY') ? null : file.text,
          })),
          ...{ unread: [], sayings, broken: sayings.length > 0, machine: 'gateway' },
          networks: ['192.168.1.0/24'],
          waiting: waiting ? { id: waiting.change.id, until: waiting.until.toISOString() } : null,
        }
      }
      case 'POST nginx/test': {
        nothingWaits()
        const tried = write(body as Draft)
        const { sayings } = read()
        back(tried)
        return { works: sayings.length === 0, sayings }
      }
      case 'PUT nginx': {
        nothingWaits()
        const change = write(body as Draft)
        const [wrong] = read().sayings
        if (wrong) {
          back(change)
          throw new Refusal(422, 'refused', `${wrong.text} in ${wrong.file}:${String(wrong.line)}`)
        }
        changes.unshift(change)
        waiting = {
          ...{ change, until: new Date(Date.now() + fake.countdownMs) },
          timer: setTimeout(() => {
            end('undone')
          }, fake.countdownMs),
        }
        return { waiting: { id: change.id, until: waiting.until.toISOString() } }
      }
      case 'POST changes/*/keep':
      case 'POST changes/*/rollback':
        if (waiting?.change.id !== own) throw new Refusal(404, 'not_found')
        end(deed === 'keep' ? 'kept' : 'undone')
        return {}
      case 'GET nginx/changes':
        return {
          changes: changes.map(({ files, ...rest }) => ({
            ...rest,
            files: files.map((one) => ({ path: one.path, before: null, beforeLink: '' })),
          })),
        }
      case 'GET nginx/changes/*': {
        const found = changes.find(({ id }) => id === own)
        if (!found) throw new Refusal(404, 'not_found')
        return {
          ...found,
          files: found.files.map(({ path: at, before, after }) => ({
            ...{ path: at, before: before?.text ?? null, beforeLink: before?.link ?? '' },
            ...{ after: after?.text ?? null, afterLink: after?.link ?? '' },
          })),
        }
      }
      case 'GET nginx/replies': {
        const { sites, streams } = read()
        const targets = [...new Set([...sites, ...streams].flatMap((one) => one.targets))].filter(
          (one) => !one.startsWith('udp:'),
        )
        return {
          replies: [
            ...sites.flatMap(({ names, listen, targets: behind }) =>
              listen
                .filter((one) => !one.includes('['))
                .map((one) => ({
                  ...{ site: names[0] ?? '', door: `127.0.0.1:${one.split(' ')[0] ?? ''}` },
                  ...{ works: fake.running && !behind.some((t) => fake.silent.has(t)), target: '' },
                })),
            ),
            ...targets.map((target) => ({
              ...{ site: '', door: '', works: !fake.silent.has(target), target },
            })),
          ],
        }
      }
      case 'GET nginx/log': {
        const wanted = url.searchParams.get('path') ?? ''
        const { sites } = read()
        const logs = sites.flatMap(({ accessLog, errorLog }) => [accessLog, errorLog])
        if (!logs.includes(wanted)) throw new Refusal(404, 'not_found')
        return {
          lines: wanted.includes('error')
            ? []
            : ['192.168.1.20 - - [30/Dec/2026:12:00:00 +0100] "GET / HTTP/1.1" 200 1204'],
        }
      }
      case 'POST nginx/start':
        fake.running = true
        return {}
      default:
        throw new Refusal(404, 'not_found')
    }
  }

  const server = createServer((request, reply) => {
    let text = ''
    request.on('data', (part: Buffer) => (text += part.toString()))
    request.on('end', () => {
      reply.setHeader('content-type', 'application/json')
      try {
        if (request.headers.authorization !== `Bearer ${secret}`) {
          throw new Refusal(401, 'credential_rejected')
        }
        const body: unknown = text ? JSON.parse(text) : undefined
        const url = new URL(request.url ?? '/', 'http://agent')
        reply.end(JSON.stringify(answer(request.method ?? '', url, body)))
      } catch (error) {
        const refusal = error instanceof Refusal ? error : new Refusal(500, 'internal')
        reply.statusCode = refusal.status
        reply.end(JSON.stringify(refusal.body))
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const files = new Map(start(pattern))
  // As our own installer writes it: nobody gets anywhere with a name that is not known.
  files.set('/etc/nginx/conf.d/default.conf', {
    text: 'server {\n    listen 80 default_server;\n    server_name _;\n    return 444;\n}\n',
    link: '',
  })
  if (asDebian) {
    const text = files.get('/etc/nginx/conf.d/wiki.conf')
    files.delete('/etc/nginx/conf.d/wiki.conf')
    if (text) files.set('/etc/nginx/sites-available/wiki', text)
    files.set('/etc/nginx/sites-enabled/wiki', { text: null, link: '../sites-available/wiki' })
  }
  const fake: FakeNginx = {
    address: new URL(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`),
    ...{ secret, files, running: true, countdownMs: 60_000, silent: new Set<string>() },
    ...{ certificates: [], way: null, refuses: '', canStream: true },
    close: () =>
      new Promise((resolve) => {
        if (waiting) clearTimeout(waiting.timer)
        server.close(() => {
          resolve()
        })
        server.closeAllConnections()
      }),
  }
  return fake
}

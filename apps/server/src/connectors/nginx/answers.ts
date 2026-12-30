import type { WebChanges, WebReplies, WebServer, WebSite } from '@let-there-be/shared'
import { z } from 'zod'
import { formOf, portsName, portsOf } from './form.ts'

/** As the agent answers (agent/nginx.go). What is empty over there may be missing. */
const list = <One extends z.ZodType>(one: One) =>
  z
    .array(one)
    .nullish()
    .transform((all) => all ?? [])

const saying = z.object({
  level: z.string(),
  text: z.string(),
  file: z.string(),
  line: z.number(),
})

export const overview = z.object({
  version: z.string(),
  running: z.boolean(),
  container: z.string(),
  folder: z.string(),
  conf: z.string(),
  ipv6: z.boolean(),
  places: list(z.object({ block: z.string(), pattern: z.string() })),
  sites: list(
    z.object({
      ...{ names: list(z.string()), listen: list(z.string()), certificate: z.string() },
      ...{ targets: list(z.string()), root: z.string(), redirect: z.string() },
      ...{ file: z.string(), line: z.number(), accessLog: z.string(), errorLog: z.string() },
    }),
  ),
  // Agents before 0.3.0 say nothing about them.
  streams: z
    .array(
      z.object({
        ...{ listen: list(z.string()), targets: list(z.string()) },
        ...{ file: z.string(), line: z.number() },
      }),
    )
    .optional(),
  canStream: z.boolean().optional(),
  files: list(
    z.object({
      ...{ path: z.string(), digest: z.string(), size: z.number(), link: z.string() },
      ...{ active: z.boolean(), secret: z.boolean(), text: z.string().nullable() },
    }),
  ),
  unread: list(z.string()),
  sayings: list(saying),
  broken: z.boolean(),
  waiting: z.object({ id: z.string(), until: z.string() }).nullable(),
  machine: z.string(),
  networks: list(z.string()),
})
export type Overview = z.infer<typeof overview>

export const tested = z.object({ works: z.boolean(), sayings: list(saying) })
export const nothing = z.object({})
export const logged = z.object({ lines: list(z.string()) })

const past = z.object({
  id: z.string(),
  at: z.string(),
  state: z.string(),
  files: list(
    z.object({
      path: z.string(),
      before: z.string().nullable(),
      beforeLink: z.string(),
    }),
  ),
})
export const pastOne = past
export const pastAll = z.object({ changes: list(past) })
export const changesOf = ({ changes }: z.infer<typeof pastAll>): WebChanges => ({
  changes: changes.map(({ files, ...rest }) => ({ ...rest, files: files.map(({ path }) => path) })),
})

export const answering = z.object({
  replies: list(
    z.object({ site: z.string(), door: z.string(), works: z.boolean(), target: z.string() }),
  ),
})
export const repliesOf = ({ replies }: z.infer<typeof answering>): WebReplies => ({
  sites: replies
    .filter(({ target }) => target === '')
    .map(({ site, door, works }) => ({ name: site, door, works })),
  targets: replies
    .filter(({ target }) => target !== '')
    .map(({ target, works }) => ({ target, works })),
})

/** The end of a file that is there, but not read by NGINX. */
export const off = '.off'

function sitesOf({ sites, files }: Overview): WebSite[] {
  const forms = new Map(
    files.flatMap(({ path, text }) => {
      const found = text === null ? undefined : formOf(text)
      return found ? [[path, found] as const] : []
    }),
  )
  // A link stands for the file that it leads to.
  const targets = new Map(
    files.flatMap(({ path, link }) =>
      link === '' ? [] : [[path, new URL(link, `file://${path}`).pathname] as const],
    ),
  )
  // What only turns away those who come with an unknown name leads nowhere, and is no site to look after.
  const real = sites.filter(
    ({ names, targets, redirect, root }) =>
      names.some((name) => name !== '_') || targets.length > 0 || redirect || root,
  )
  const shown = real.map((site): WebSite => {
    // Whoever changes it means the file, and never the link.
    const file = targets.get(site.file) ?? site.file
    const found = forms.get(file)
    return {
      ...{ ...site, file },
      kind: found ? (found.isChanged ? 'changed' : 'ours') : 'foreign',
      ...{ isOn: true, form: found?.form ?? null },
    }
  })
  const on = new Set(shown.map(({ file }) => file))
  const sleeping = [...forms].flatMap(([path, { form, isChanged }]): WebSite[] => {
    if (on.has(path)) return []
    const { scheme, host, port } = form.target
    return [
      {
        ...{ names: form.names, listen: [], certificate: form.certificate?.chain ?? '' },
        targets: [`${scheme}://${host.includes(':') ? `[${host}]` : host}:${String(port)}`],
        ...{ root: '', redirect: '', file: path, line: 1, accessLog: '', errorLog: '' },
        ...{ kind: isChanged ? 'changed' : 'ours', isOn: false, form },
      },
    ]
  })
  // The part that only sends people on to the encrypted one is no site of its own.
  return [...shown, ...sleeping].filter(
    ({ form, redirect, file }) =>
      form === null ||
      redirect === '' ||
      !shown.some((other) => other.file === file && other.redirect === ''),
  )
}

export const portsPath = ({ folder }: Pick<Overview, 'folder'>) => `${folder}/${portsName}`

function portsIn(found: Overview): WebServer['ports'] {
  const { streams, canStream, files } = found
  const file = portsPath(found)
  const own = portsOf(files.find(({ path }) => path === file)?.text ?? '')
  return {
    missing: streams === undefined ? 'agent' : canStream ? null : 'module',
    ...{ file, ours: own?.form ?? [], isChanged: own?.isChanged ?? false },
    others: (streams ?? []).filter((one) => one.file !== file),
  }
}

export function serverOf(found: Overview, now = Date.now()): WebServer {
  const { version, container, folder, unread, sayings, machine, networks, waiting } = found
  return {
    ...{ version, container, folder, unread, sayings, machine, networks },
    ...{ isRunning: found.running, isBroken: found.broken, sites: sitesOf(found) },
    ports: portsIn(found),
    files: found.files.map(({ path, digest, size, link, active, secret, text }) => ({
      ...{ path, digest, size, link, isActive: active, isSecret: secret },
      isReadable: text !== null,
    })),
    waiting: waiting && {
      id: waiting.id,
      secondsLeft: Math.max(0, Math.round((Date.parse(waiting.until) - now) / 1000)),
    },
  }
}

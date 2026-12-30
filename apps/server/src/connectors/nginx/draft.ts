import type { PortForm, SiteForm, WebDraft, WebWish } from '@let-there-be/shared'
import { posix } from 'node:path'
import { Problem } from '../../problem.ts'
import { off, portsPath, type Overview } from './answers.ts'
import { common, fileNameOf, fileOf, portsFileOf } from './form.ts'

type File = WebDraft['files'][number]
/** What a file was before a change. Neither text nor link: there was none. */
export interface Before {
  path: string
  before: string | null
  beforeLink: string
}

const commonName = '00-let-there-be-common.conf'
const { basename, dirname, join, relative } = posix

/**
 * Where a site belongs on this machine: a file that NGINX reads itself, or, as Debian does it, a file in
 * one folder and a link to it in another.
 */
function placeFor({ places }: Overview): { files: string; links: string | null } {
  const read = places.filter(({ block }) => block === 'http').map(({ pattern }) => pattern)
  const links = read.find((one) => /\/sites-enabled\/\*(\.conf)?$/.test(one))
  if (links) {
    const folder = dirname(links)
    return { files: join(dirname(folder), 'sites-available'), links: folder }
  }
  const files =
    read.find((one) => one.endsWith('/conf.d/*.conf')) ??
    read.find((one) => one.endsWith('/*.conf'))
  if (!files) throw new Problem('conflict', { detail: 'no_site_folder' })
  return { files: dirname(files), links: null }
}

/** `443 ssl`, `[::]:80`, `10.0.0.1:81`, `10.0.0.1`: which port that is. */
export function portIn(listen: string): number {
  const [address = ''] = listen.split(' ')
  if (address.startsWith('unix:')) return 0
  const [, port = '80'] = /(?:^|:)(\d+)$/.exec(address) ?? []
  return Number(port)
}

/** What a wish means in files. Nothing is written here. */
export function draftOf(now: Overview, wish: WebWish, past: readonly Before[] = []): WebDraft {
  const at = (path: string) => now.files.find((one) => one.path === path)
  const file = (path: string, text: string | null, link = ''): File => ({
    ...{ path, digest: at(path)?.digest ?? '', text, link },
  })
  const known = (path: string) => {
    const found = at(path)
    if (!found) throw new Problem('not_found')
    return found
  }
  const linksTo = (path: string) =>
    now.files.filter(
      ({ path: from, link }) => link !== '' && posix.resolve(dirname(from), link) === path,
    )

  if ('files' in wish) return wish
  if ('before' in wish) {
    return { files: past.map((one) => file(one.path, one.before, one.beforeLink)) }
  }
  if ('remove' in wish) {
    const { path } = known(wish.remove)
    // The links first: one that leads nowhere keeps NGINX from starting.
    return { files: [...linksTo(path), known(path)].map((one) => file(one.path, null)) }
  }
  if ('ports' in wish) return { files: forwarded(wish.ports) }
  if ('turn' in wish) return { files: turned(wish.turn, wish.on) }
  return { files: written(wish.form, wish.file) }

  function forwarded(ports: readonly PortForm[]): File[] {
    if (!now.canStream) throw new Problem('unsupported_version', { detail: 'no_streams' })
    const path = portsPath(now)
    // Both would be told that the port is taken, and only once it is too late to say it nicely.
    const taken = new Set(now.sites.flatMap(({ listen }) => listen.map(portIn)))
    const twice = ports.find(
      ({ isOn, protocol, port }) => isOn && protocol !== 'udp' && taken.has(port),
    )
    if (twice) throw new Problem('conflict', { detail: 'port_of_sites' })
    const main = known(now.conf)
    const isRead = now.places.some(({ block, pattern }) => block === 'stream' && pattern === path)
    const line = `    include ${path};`
    const start = /^[ \t]*stream\s*\{[ \t]*$/m
    const text = main.text ?? ''
    return [
      ...(isRead
        ? []
        : [
            file(
              now.conf,
              start.test(text)
                ? text.replace(start, (found) => `${found}\n${line}`)
                : `${text.trimEnd()}\n\n# Ports that Let There Be forwards.\nstream {\n${line}\n}\n`,
            ),
          ]),
      file(path, portsFileOf(ports, now)),
    ]
  }

  function turned(path: string, on: boolean): File[] {
    const { text, active } = known(path)
    const { links } = placeFor(now)
    if (links !== null && dirname(path) !== links) {
      const there = linksTo(path)
      if (!on) return there.map((one) => file(one.path, null))
      const from = join(links, basename(path))
      return [file(from, null, relative(links, path))]
    }
    if (text === null || on === active) throw new Problem('conflict', { detail: 'file_changed' })
    const other = on ? path.slice(0, -off.length) : path + off
    if (at(other)) throw new Problem('conflict', { detail: 'site_there' })
    return [file(path, null), file(other, text)]
  }

  function written(form: SiteForm, existing: string | null): File[] {
    const text = fileOf(form, now)
    const { files, links } = placeFor(now)
    // It keeps its file when its name changes. So its history stays in one place.
    const path = existing ?? join(files, fileNameOf(form))
    if (existing === null && at(path)) throw new Problem('conflict', { detail: 'site_there' })
    if (existing !== null) known(existing)
    // It is read where sites are read, so one place is enough for all of them.
    const shared = links === null ? join(files, commonName) : join(links, commonName)
    return [
      ...(at(shared)?.text === common ? [] : [file(shared, common)]),
      file(path, text),
      ...(existing === null && links !== null
        ? [file(join(links, basename(path)), null, relative(links, path))]
        : []),
    ]
  }
}

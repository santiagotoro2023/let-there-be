import type { SiteForm, WebDraft, WebWish } from '@let-there-be/shared'
import { posix } from 'node:path'
import { Problem } from '../../problem.ts'
import { off, type Overview } from './answers.ts'
import { common, fileNameOf, fileOf } from './form.ts'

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
  if ('turn' in wish) return { files: turned(wish.turn, wish.on) }
  return { files: written(wish.form, wish.file) }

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

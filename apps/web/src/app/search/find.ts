import type { IconName } from '../../ui'

export interface Entry {
  /** The same for ever and in every group: favourites are kept by it. */
  id: string
  title: string
  second?: string
  /** More words that find it. */
  words?: string
  icon: IconName
  keys?: readonly string[] | undefined
  /** Where it leads. */
  to?: string
  /** The part of that page. */
  view?: string
  /**
   * What it does to a thing. It is offered only when somebody types this: whoever types the name of
   * a machine and presses Enter wants to see it, not to restart it.
   */
  verb?: string
  /** What it does instead. */
  run?: () => void
  /** The page in the original interface, for Ctrl Enter. */
  original?: string
}

export interface Group {
  id: string
  title: string
  entries: readonly Entry[]
}

export const most = 5

/** Lower case and without accents: "ubersicht" finds "Übersicht". */
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** How well a title fits one word: it starts with it, one of its words does, it is in it, or not. */
const distance = (title: string, word: string): number =>
  title.startsWith(word) ? 0 : title.includes(` ${word}`) ? 1 : title.includes(word) ? 2 : 3

/** All words have to appear. The title that fits them best comes first. */
export function find(entries: readonly Entry[], query: string): readonly Entry[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  return entries
    .flatMap((entry) => {
      const title = plain(entry.title)
      const all = plain(`${entry.title} ${entry.second ?? ''} ${entry.words ?? ''}`)
      if (!words.every((word) => all.includes(word))) return []
      const verb = entry.verb && plain(entry.verb)
      if (verb && !words.some((word) => verb.startsWith(word))) return []
      const rank =
        title === words.join(' ') ? -1 : words.reduce((sum, word) => sum + distance(title, word), 0)
      return [{ entry, rank }]
    })
    .sort((one, other) => one.rank - other.rank)
    .slice(0, most)
    .map(({ entry }) => entry)
}

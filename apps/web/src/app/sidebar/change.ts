import { getPreferences, setPreferences } from '../preferences'
import { categoryIds } from '../categories'
import { pinId, reorder, type OwnApp, type OwnGroup } from './arrange'

/** What people do to their sidebar, from its menu and from the settings. */

/** With every group, so that the order says nothing about which apps there are. */
export function orderSidebar(shown: readonly string[]): void {
  const { railOrder, railGroups, railPins } = getPreferences()
  const all = [...categoryIds, ...railGroups.map(({ id }) => id), ...railPins.map(pinId)]
  const before = [...new Set([...railOrder, ...all])]
  setPreferences({ railOrder: reorder(before, shown) })
}

/** Shows the apps of a group below it, or no longer. */
export function unfoldGroup(id: string, open: boolean): void {
  const rest = getPreferences().railOpen.filter((one) => one !== id)
  setPreferences({ railOpen: open ? [...rest, id] : rest })
}

export function showGroup(id: string, show: boolean): void {
  const rest = getPreferences().railHidden.filter((one) => one !== id)
  setPreferences({ railHidden: show ? rest : [...rest, id] })
}

/** An app, or a page as `page:<id>`. */
export function pinApp(id: string, pin: boolean): void {
  const rest = getPreferences().railPins.filter((one) => one !== id)
  setPreferences({ railPins: pin ? [...rest, id] : rest })
}

/** Without anything that is undefined, and nothing at all if nothing is left. */
const tidy = <Thing extends object>(thing: Thing): Partial<Thing> =>
  Object.fromEntries(
    Object.entries(thing).filter(([, value]) => value !== undefined),
  ) as Partial<Thing>

export function changeApp(id: string, change: OwnApp): void {
  const { [id]: now, ...rest } = getPreferences().ownApps
  const next = tidy({ ...now, ...change })
  setPreferences({ ownApps: Object.keys(next).length > 0 ? { ...rest, [id]: next } : rest })
}

export function changeGroup(id: string, change: Omit<OwnGroup, 'id'>): void {
  const { railGroups } = getPreferences()
  const now = railGroups.find((group) => group.id === id)
  const next = { id, ...tidy({ name: now?.name, icon: now?.icon, ...change }) }
  const isPlain = !isOwn(id) && Object.keys(next).length === 1
  setPreferences({
    railGroups: now
      ? railGroups.flatMap((group) => (group.id !== id ? group : isPlain ? [] : next))
      : isPlain
        ? railGroups
        : [...railGroups, next],
  })
}

export const isOwn = (id: string): boolean => id.startsWith('own-')

export function addGroup(name: string): string {
  const id = `own-${crypto.getRandomValues(new Uint32Array(1))[0]?.toString(36) ?? ''}`
  changeGroup(id, { name, icon: 'folder' })
  return id
}

/** Its apps go back to where they came from. */
export function removeGroup(id: string): void {
  const { railGroups, ownApps, railOrder, railHidden, railOpen } = getPreferences()
  setPreferences({
    railGroups: railGroups.filter((group) => group.id !== id),
    railOrder: railOrder.filter((one) => one !== id),
    railHidden: railHidden.filter((one) => one !== id),
    railOpen: railOpen.filter((one) => one !== id),
    ownApps: Object.fromEntries(
      Object.entries(ownApps).flatMap(([app, own]) => {
        if (own.group !== id) return [[app, own]]
        const rest = tidy({ ...own, group: undefined })
        return Object.keys(rest).length > 0 ? [[app, rest]] : []
      }),
    ),
  })
}

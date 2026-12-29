import { categories, categoryIds, type Category } from '../categories'

/** A group with a name or an icon of one's own, or a whole group of one's own. */
export interface OwnGroup {
  id: string
  name?: string | undefined
  icon?: string | undefined
}
/** What somebody has changed about an app, only for themselves. */
export interface OwnApp {
  name?: string | undefined
  group?: string | undefined
  /** One of ours, or `upload:` and the ID of a picture. */
  icon?: string | undefined
}
export interface Arrangement {
  railOrder: readonly string[]
  railHidden: readonly string[]
  railPins: readonly string[]
  railGroups: readonly OwnGroup[]
  ownApps: Readonly<Record<string, OwnApp>>
}
export interface Known {
  id: string
  name: string
  category: Category
}

export interface SidebarGroup<App extends Known> {
  id: string
  /** Undefined: the app's own word for it. */
  name: string | undefined
  icon: string
  /** Follows "g". Groups of one's own have none. */
  key: string | undefined
  apps: readonly App[]
  hidden: boolean
}

const isPage = (pin: string): boolean => pin.startsWith('page:')
/** Pins stand in the same order as the groups, so they need a name that no group can have. */
export const pinId = (pin: string): string => (isPage(pin) ? pin : `app:${pin}`)

/** With the names and icons somebody has given them. */
export const named = <App extends Known>(
  apps: readonly App[],
  { ownApps }: Pick<Arrangement, 'ownApps'>,
): (App & Pick<OwnApp, 'icon'>)[] =>
  apps.map((app) => {
    const { name = app.name, icon } = ownApps[app.id] ?? {}
    return { ...app, name, ...(icon && { icon }) }
  })

const isCategory = (id: string): id is Category => id in categories

/** A group that is gone gives its apps back to where they came from. */
export const groupOf = (
  { id, category }: Pick<Known, 'id' | 'category'>,
  { ownApps, railGroups }: Pick<Arrangement, 'ownApps' | 'railGroups'>,
): string => {
  const chosen = ownApps[id]?.group
  if (!chosen) return category
  return isCategory(chosen) || railGroups.some((one) => one.id === chosen) ? chosen : category
}

const byOrder = (order: readonly string[]) => {
  const placeOf = (id: string) => {
    const place = order.indexOf(id)
    return place < 0 ? order.length : place
  }
  return (one: { id: string }, other: { id: string }) => placeOf(one.id) - placeOf(other.id)
}

/** Every group there is, also empty ones and hidden ones, for the page that arranges them. */
export function allGroups<App extends Known>(
  apps: readonly App[],
  now: Arrangement,
): SidebarGroup<App>[] {
  const own = now.railGroups.filter(({ id }) => !isCategory(id)).map(({ id }) => id)
  return [...categoryIds, ...own]
    .map((id) => {
      const mine = now.railGroups.find((one) => one.id === id)
      const known = isCategory(id) ? categories[id] : undefined
      return {
        id,
        name: mine?.name,
        icon: mine?.icon ?? known?.icon ?? 'folder',
        key: known?.key,
        apps: apps.filter((app) => groupOf(app, now) === id),
        hidden: now.railHidden.includes(id),
      }
    })
    .sort(byOrder(now.railOrder))
}

export type SidebarEntry<App extends Known> =
  | (SidebarGroup<App> & { kind: 'group' })
  | { kind: 'pin'; id: string; app: App }
  | { kind: 'page'; id: string }

/**
 * What stands in the sidebar. `apps` are those the server gives this person: a pin or a name for
 * another one, for example from an imported file, shows nothing.
 */
export function sidebarOf<App extends Known>(
  apps: readonly App[],
  now: Arrangement,
  /** The pages this person has, as `page:<id>`. */
  pages: readonly string[] = [],
): SidebarEntry<App>[] {
  const groups = allGroups(apps, now)
    // A pinned app has its own place and leaves the one it had.
    .map((group) => ({ ...group, apps: group.apps.filter(({ id }) => !now.railPins.includes(id)) }))
    .filter((group) => group.apps.length > 0 && !group.hidden)
    .map((group) => ({ ...group, kind: 'group' as const }))
  const pins = [...new Set(now.railPins)].flatMap((id): SidebarEntry<App>[] => {
    if (isPage(id)) return pages.includes(id) ? [{ kind: 'page' as const, id }] : []
    const app = apps.find((one) => one.id === id)
    return app ? [{ kind: 'pin' as const, id: pinId(id), app }] : []
  })
  return [...groups, ...pins].sort(byOrder(now.railOrder))
}

/**
 * The new order after a move among those that show. Hidden ones, and those of apps that are away,
 * keep their place behind the one they followed.
 */
export function reorder(before: readonly string[], shown: readonly string[]): string[] {
  const visible = new Set(shown)
  const next: string[] = [...shown]
  before.forEach((id, index) => {
    if (visible.has(id)) return
    const leader = before.slice(0, index).findLast((one) => next.includes(one))
    next.splice(leader ? next.indexOf(leader) + 1 : 0, 0, id)
  })
  return next
}

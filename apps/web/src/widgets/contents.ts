import type { PlacedWidget } from '../app/preferences'
import type { Entry } from '../app/search/find'
import { useSources } from '../app/search/useSources'

export type WidgetSettings = NonNullable<PlacedWidget['settings']>
export interface WidgetProps {
  settings?: WidgetSettings | undefined
}

export interface Bookmark {
  name: string
  url: string
}

export const linksIn = (settings: WidgetSettings | undefined): Bookmark[] =>
  Array.isArray(settings?.links)
    ? settings.links.filter((one): one is Bookmark => typeof one === 'object')
    : []

export const standardActions: readonly string[] = ['action:add', 'page:activity']

const prefixes: Partial<Record<string, string>> = { pages: 'page', apps: 'app', actions: 'action' }

/** Everything a quick action can be, with a name that stays: `page:home`, `app:jellyfin`. */
export const useActions = (): (Entry & { group: string })[] =>
  useSources().flatMap(({ id, title, entries }) => {
    const prefix = prefixes[id]
    return prefix
      ? entries.map((entry) => ({ ...entry, id: `${prefix}:${entry.id}`, group: title }))
      : []
  })

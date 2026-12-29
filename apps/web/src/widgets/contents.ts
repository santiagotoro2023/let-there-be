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

/** Everything a quick action can be, by the name that search and favourites use too. */
export const useActions = (): (Entry & { group: string })[] =>
  useSources().flatMap(({ title, entries }) => entries.map((entry) => ({ ...entry, group: title })))

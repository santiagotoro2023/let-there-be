import type { Arrangement } from '../ui'
import {
  setPreferences,
  usePreferences,
  usePreferenceState,
  type ListSettings,
  type Preferences,
} from './preferences'

export type SavedFilter = NonNullable<ListSettings['filters']>[number]

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  (typeof value === 'object' && value !== null && Object.keys(value).length === 0)
const withoutEmpty = <Thing extends object>(thing: Thing): Thing =>
  Object.fromEntries(Object.entries(thing).filter(([, value]) => !isEmpty(value))) as Thing

/** With a change to one list. What says nothing is left out, down to the last list. */
export function withList(
  lists: Preferences['lists'],
  list: string,
  change: Partial<ListSettings>,
): Preferences['lists'] | null {
  const next = withoutEmpty({ ...lists, [list]: withoutEmpty({ ...lists[list], ...change }) })
  return isEmpty(next) ? null : next
}

/** How this person has arranged a list, and the filters they have saved for it. */
export function useList(list: string) {
  const { lists } = usePreferences()
  const { isLocked } = usePreferenceState()
  const now = lists[list] ?? {}
  const change = (next: Partial<ListSettings>) => {
    setPreferences({ lists: withList(lists, list, next) })
  }
  return {
    filters: now.filters ?? [],
    saveFilters: isLocked('lists')
      ? undefined
      : (filters: readonly SavedFilter[]) => {
          change({ filters: [...filters] })
        },
    /** For a `Table`. None if an admin has fixed the lists for everyone. */
    arrangement: {
      value: now,
      onChange: isLocked('lists')
        ? undefined
        : ({ order, hidden, shown, widths, sort }: Arrangement) => {
            change({
              order: order && [...order],
              hidden: hidden && [...hidden],
              shown: shown && [...shown],
              widths,
              sort,
            })
          },
    },
  }
}

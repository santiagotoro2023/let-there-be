import { usePreferences, type Preferences } from './preferences'

/** What a shortcut can do everywhere, and its keys until somebody chooses others. */
export const actionKeys = {
  search: 'ctrl k',
  helper: 'ctrl j',
  panel: 'ctrl b',
  pageSearch: '/',
  shortcuts: '?',
  home: 'g h',
  settings: 'g ,',
} as const
export type Action = keyof typeof actionKeys
export const actions = Object.keys(actionKeys) as Action[]

/** The name under which the keys of a place in the sidebar are kept. */
export const goTo = (entry: string): string => `go:${entry}`

/** The keys of an action for this person. Undefined: it has none. */
export function keyOf(
  id: string,
  standard: string | undefined,
  { keys, singleKeys }: Pick<Preferences, 'keys' | 'singleKeys'>,
): string | undefined {
  // Whoever gives our keys to something else means that, so they do nothing else any more.
  const taken = standard !== undefined && Object.values(keys).includes(standard)
  const key = keys[id] ?? (taken ? undefined : standard)
  return key && (singleKeys || /^(ctrl|alt) /.test(key)) ? key : undefined
}

/** As they stand on the keyboard. */
export const shownKeys = (key: string | undefined): readonly string[] | undefined =>
  key?.split(' ').map((one) => one.charAt(0).toUpperCase() + one.slice(1))

export function useKeys() {
  const now = usePreferences()
  return {
    keyOf: (id: string, standard?: string) => keyOf(id, standard, now),
    keyFor: (action: Action) => keyOf(action, actionKeys[action], now),
  }
}

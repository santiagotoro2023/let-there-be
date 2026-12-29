import { createStore } from './store'

const places = createStore<readonly string[]>([])
/** The last pages somebody was on, newest first. Empty: they have only just come in. */
export const useLastPlaces = places.use

export const rememberPlace = (path: string): void => {
  places.set((all) => [path, ...all.filter((other) => other !== path)].slice(0, 12))
}

/** Where one person was is nothing for the next one at the same computer. */
export const forgetPlaces = (): void => {
  places.set([])
}

/** The address of what somebody has chosen to open first. An app they do not see (any more): Home. */
export function startPath(start: string, apps: readonly { id: string }[]): string {
  if (start === 'alerts' || start === 'activity') return `/${start}`
  const app = start.startsWith('app:') && apps.find(({ id }) => id === start.slice(4))
  return app ? `/a/${app.id}` : '/'
}

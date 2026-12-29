import { createStore } from '../app/store'
import { useHouse } from './house'

/** Alerts that ended by themselves. */
const over = [
  { id: 'gateway', app: 'nginx', kind: 'silent', minutesAgo: 60 * 26, lasted: 4 },
  { id: 'films', app: 'jellyfin', kind: 'silent', minutesAgo: 60 * 24 * 6, lasted: 11 },
] as const

const muted = createStore<Readonly<Record<string, number>>>({})
/** Until when, in milliseconds. */
export const mute = (id: string, hours: number): void => {
  muted.set((all) => ({ ...all, [id]: Date.now() + hours * 3_600_000 }))
}
export const unmute = (id: string): void => {
  muted.set((all) => Object.fromEntries(Object.entries(all).filter(([other]) => other !== id)))
}

export function useAlerts() {
  const { problems, scenario, appOf, apps } = useHouse()
  const until = muted.use()
  return {
    open: [...problems]
      .sort((one, other) => one.minutesAgo - other.minutesAgo)
      .map((problem) => ({ ...problem, mutedUntil: until[problem.id] })),
    resolved:
      scenario === 'first' ? [] : over.filter(({ app }) => apps.some(({ id }) => id === app)),
    nameOf: (app: string) => appOf(app)?.name ?? app,
  }
}

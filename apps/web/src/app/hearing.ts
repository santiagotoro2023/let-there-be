import type { Alert } from '@let-there-be/shared'
import type { Patience, Preferences, QuietHours } from './preferences'

export const kindId = (kind: string): string => `kind:${kind}`
export const appId = (app: string): string => `app:${app}`

/** Minutes until somebody hears of an alert. */
const minutesOf = (patience: Patience): number =>
  patience === 'now' ? 0 : patience === 'never' ? Infinity : Number(patience)

/** Whether it is a time at which nobody wants to be disturbed. Over midnight as well. */
export function isQuiet({ on, from, to }: QuietHours, now: Date): boolean {
  if (!on) return false
  const hour = now.getHours()
  return from <= to ? hour >= from && hour < to : hour >= from || hour < to
}

/** Whether the bell and Home speak of an alert. The page of the alerts lists it in any case. */
export function isLoud(
  { kind, app, mutedUntil, startedAt }: Alert,
  { alertsFor, quietHours }: Pick<Preferences, 'alertsFor' | 'quietHours'>,
  now: Date,
): boolean {
  if (mutedUntil !== null || isQuiet(quietHours, now)) return false
  const wishes = [alertsFor[kindId(kind)], app === null ? undefined : alertsFor[appId(app)]]
  const wait = Math.max(...wishes.map((wish) => minutesOf(wish ?? 'now')))
  // An alert from this moment can be younger than the last look at the clock.
  return wait === 0 || now.getTime() - Date.parse(startedAt) >= wait * 60_000
}

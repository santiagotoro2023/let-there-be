import type { Alert } from '@let-there-be/shared'
import { describe, expect, it } from 'vitest'
import { isLoud, isQuiet } from './hearing'
import { defaults } from './preferences'

const at = (time: string) => new Date(`2026-12-29T${time}:00`)
const alert: Alert = {
  ...{ id: '1', kind: 'silent', app: 'a1', thing: 'Jellyfin', endedAt: null, mutedUntil: null },
  startedAt: at('12:00').toISOString(),
}
const with_ = (alertsFor: (typeof defaults)['alertsFor']) => ({ ...defaults, alertsFor })

describe('alerts', () => {
  it('are heard at once until somebody wants it otherwise', () => {
    expect(isLoud(alert, defaults, at('12:00'))).toBe(true)
    // The clock was last looked at before it began.
    expect(isLoud(alert, defaults, at('11:59'))).toBe(true)
    expect(isLoud({ ...alert, mutedUntil: 'then' }, defaults, at('12:00'))).toBe(false)
  })

  it('wait for the longer of the two wishes, for the app and for the kind', () => {
    const wishes = with_({ 'app:a1': '15', 'kind:silent': '5' })
    expect(isLoud(alert, wishes, at('12:14'))).toBe(false)
    expect(isLoud(alert, wishes, at('12:15'))).toBe(true)
    expect(isLoud({ ...alert, app: null }, wishes, at('12:05'))).toBe(true)
    expect(isLoud(alert, with_({ 'kind:silent': 'never' }), at('23:00'))).toBe(false)
  })

  it('are quiet in the quiet hours, also over midnight', () => {
    const night = { on: true, from: 22, to: 7 }
    expect(['21:59', '22:00', '00:00', '06:59', '07:00'].map((t) => isQuiet(night, at(t)))).toEqual(
      [false, true, true, true, false],
    )
    const noon = { on: true, from: 12, to: 14 }
    expect(['11:59', '12:00', '14:00'].map((t) => isQuiet(noon, at(t)))).toEqual([
      ...[false, true, false],
    ])
    expect(isQuiet({ ...night, on: false }, at('23:00'))).toBe(false)
    expect(isLoud(alert, { ...defaults, quietHours: noon }, at('12:30'))).toBe(false)
  })
})

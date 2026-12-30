/** Schedules as Proxmox writes them, a subset of the calendar events of systemd: `sat 02:00`. */

export const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Weekday = (typeof weekdays)[number]

export type Schedule =
  | { how: 'hourly' }
  | { how: 'daily' | 'workdays' | 'monthly'; time: string }
  | { how: 'weekly'; day: Weekday; time: string }
  /** One that somebody has written themselves. */
  | { how: 'own'; text: string }

const time = String.raw`([01]?\d|2[0-3]):([0-5]\d)(?::00)?`
const forms = {
  daily: new RegExp(`^${time}$`),
  workdays: new RegExp(`^mon(?:\\.\\.|-)fri ${time}$`),
  monthly: new RegExp(`^(?:\\*-)?\\*-0?1 ${time}$`),
  weekly: new RegExp(`^(${weekdays.join('|')}) ${time}$`),
} as const
const clock = (hour = '', minute = '') => `${hour.padStart(2, '0')}:${minute}`

export function readSchedule(text: string): Schedule {
  const said = text.trim().toLowerCase()
  if (['hourly', '*:00', '*:0'].includes(said)) return { how: 'hourly' }
  if (said === 'daily') return { how: 'daily', time: '00:00' }
  if (said === 'monthly') return { how: 'monthly', time: '00:00' }
  if (said === 'weekly') return { how: 'weekly', day: 'mon', time: '00:00' }
  for (const how of ['daily', 'workdays', 'monthly'] as const) {
    const found = forms[how].exec(said)
    if (found) return { how, time: clock(found[1], found[2]) }
  }
  const [, day, hour, minute] = forms.weekly.exec(said) ?? []
  const known = weekdays.find((one) => one === day)
  if (known) return { how: 'weekly', day: known, time: clock(hour, minute) }
  return { how: 'own', text }
}

export function writeSchedule(schedule: Schedule): string {
  if (schedule.how === 'hourly') return '*:00'
  if (schedule.how === 'own') return schedule.text
  if (schedule.how === 'weekly') return `${schedule.day} ${schedule.time}`
  const before = { daily: '', workdays: 'mon..fri ', monthly: '*-01 ' }
  return `${before[schedule.how]}${schedule.time}`
}

import type { LogLine } from '../ui'

/** The log of any app. */
export function logOf({ name, address }: { name: string; address: string }): readonly LogLine[] {
  return [
    { id: 1, time: '06:00:01', text: `${name} starts` },
    { id: 2, time: '06:00:04', text: 'Database opened' },
    { id: 3, time: '06:00:06', text: `Listening on ${address}` },
    { id: 4, time: '06:00:36', text: 'Health check passed' },
    { id: 5, time: '09:41:12', text: 'Answer took 2140 ms', tone: 'warn' },
    { id: 6, time: '13:20:08', text: 'Health check passed' },
  ]
}

import { useMemo } from 'react'
import { useHouse, type SampleEvent } from './house'
import { useViewer } from './people'

export interface Activity extends Omit<SampleEvent, 'kind'> {
  kind: SampleEvent['kind'] | 'renewal'
  from: 'home' | 'vpn' | 'app'
  result: 'done' | 'failed'
}

const day = 60 * 24
const earlier: readonly Activity[] = [
  {
    id: 'entry-5',
    person: '',
    app: 'paperless',
    kind: 'renewal',
    thing: 'documents.example.ch',
    minutesAgo: 190,
    from: 'app',
    result: 'failed',
  },
  {
    id: 'entry-6',
    person: 'Luca',
    app: 'paperless',
    kind: 'document',
    thing: 'Quittung Velowerkstatt',
    minutesAgo: 2 * day,
    from: 'vpn',
    result: 'done',
  },
  {
    id: 'entry-7',
    person: 'Marco',
    app: 'proxmox',
    kind: 'started',
    thing: 'apps-01',
    minutesAgo: 12 * day,
    from: 'home',
    result: 'done',
  },
]

/** Admins see everything, others only what they did themselves. */
export function useActivity(): readonly Activity[] {
  const { events, scenario, problems } = useHouse()
  const { admin, person, as } = useViewer()
  const name = as?.name ?? person.name
  return useMemo(
    () =>
      [
        ...events.map((event): Activity => ({
          ...event,
          id: `entry-${event.id}`,
          from: event.person ? 'home' : 'app',
          result: 'done',
        })),
        ...(scenario === 'first' ? [] : earlier),
      ]
        .filter(({ kind }) => kind !== 'renewal' || problems.length > 0)
        .filter((one) => admin || one.person === name)
        .sort((one, other) => one.minutesAgo - other.minutesAgo),
    [events, scenario, problems, admin, name],
  )
}

import { createStore } from './store'

/** Hosts and machines of the sample house. Nothing here is measured. */
export interface Host {
  id: string
  processor: number
  cores: number
  /** GiB, GB */
  memory: { used: number; total: number }
  disk: { used: number; total: number }
  temperature: number
  version: string
  uptime: number
}

export const hosts: readonly Host[] = [
  {
    id: 'pve',
    processor: 22,
    cores: 16,
    memory: { used: 40, total: 64 },
    disk: { used: 1100, total: 2000 },
    temperature: 47,
    version: '9.1.4',
    uptime: 60 * 24 * 41,
  },
  {
    id: 'pve2',
    processor: 6,
    cores: 4,
    memory: { used: 9, total: 16 },
    disk: { used: 180, total: 500 },
    temperature: 39,
    version: '9.1.4',
    uptime: 60 * 24 * 12,
  },
]

export interface Snapshot {
  name: string
  text: string
  minutesAgo: number
}
export interface Backup {
  id: string
  minutesAgo: number
  size: number
  place: string
}
export interface Guest {
  id: string
  name: string
  kind: 'vm' | 'ct'
  host: string
  state: 'running' | 'stopped' | 'starting' | 'stopping'
  processor: number
  cores: number
  memory: { used: number; total: number }
  disk: { used: number; total: number }
  uptime: number
  address?: string
  tags: readonly string[]
  /** This app itself runs here. */
  own?: boolean
  snapshots: readonly Snapshot[]
  backups: readonly Backup[]
}

const day = 60 * 24
const backups = (size: number): readonly Backup[] =>
  [0.4, 1.4, 2.4, 7.4].map((days) => ({
    id: String(days),
    minutesAgo: Math.round(days * day),
    size,
    place: 'backup',
  }))

const guests = createStore<readonly Guest[]>([
  {
    id: '100',
    name: 'let-there-be',
    kind: 'vm',
    host: 'pve',
    state: 'running',
    processor: 3,
    cores: 2,
    memory: { used: 1.4, total: 4 },
    disk: { used: 9, total: 32 },
    uptime: 12 * day,
    address: '10.0.0.10',
    tags: ['core'],
    own: true,
    snapshots: [],
    backups: backups(6),
  },
  {
    id: '101',
    name: 'gateway',
    kind: 'vm',
    host: 'pve',
    state: 'running',
    processor: 1,
    cores: 1,
    memory: { used: 0.3, total: 1 },
    disk: { used: 3, total: 10 },
    uptime: 41 * day,
    address: '10.0.0.2',
    tags: ['core'],
    snapshots: [],
    backups: backups(2),
  },
  {
    id: '102',
    name: 'apps-01',
    kind: 'vm',
    host: 'pve',
    state: 'running',
    processor: 31,
    cores: 8,
    memory: { used: 21.6, total: 24 },
    disk: { used: 210, total: 400 },
    uptime: 12 * day,
    address: '10.0.0.20',
    tags: ['apps'],
    snapshots: [
      { name: 'before-update', text: 'Before the update of Immich', minutesAgo: 3 * day },
    ],
    backups: backups(148),
  },
  {
    id: '104',
    name: 'build-01',
    kind: 'vm',
    host: 'pve',
    state: 'running',
    processor: 64,
    cores: 4,
    memory: { used: 5.2, total: 8 },
    disk: { used: 38, total: 80 },
    uptime: 48,
    address: '10.0.0.24',
    tags: ['test'],
    snapshots: [],
    backups: [],
  },
  {
    id: '110',
    name: 'windows',
    kind: 'vm',
    host: 'pve',
    state: 'stopped',
    processor: 0,
    cores: 4,
    memory: { used: 0, total: 8 },
    disk: { used: 64, total: 120 },
    uptime: 0,
    tags: [],
    snapshots: [],
    backups: backups(52),
  },
  {
    id: '120',
    name: 'dns',
    kind: 'ct',
    host: 'pve2',
    state: 'running',
    processor: 1,
    cores: 1,
    memory: { used: 0.2, total: 0.5 },
    disk: { used: 1, total: 4 },
    uptime: 12 * day,
    address: '10.0.0.3',
    tags: ['core'],
    snapshots: [],
    backups: backups(1),
  },
])
export const useGuests = guests.use

const change = (id: string, next: Partial<Guest> | ((guest: Guest) => Partial<Guest>)): void => {
  guests.set((all) =>
    all.map((guest) =>
      guest.id === id ? { ...guest, ...(typeof next === 'function' ? next(guest) : next) } : guest,
    ),
  )
}
export const changeGuest = change

/** Runs a power action and says when it is done. */
export function power(id: string, action: 'start' | 'stop' | 'restart', done: () => void): void {
  change(id, { state: action === 'start' ? 'starting' : 'stopping' })
  window.setTimeout(() => {
    change(id, ({ memory }) =>
      action === 'stop'
        ? { state: 'stopped', processor: 0, memory: { ...memory, used: 0 }, uptime: 0 }
        : {
            state: 'running',
            processor: 12,
            memory: { ...memory, used: memory.total * 0.4 },
            uptime: 1,
          },
    )
    done()
  }, 1600)
}

export const libraries = [
  { id: 'media', name: 'media', size: '3.1 TB' },
  { id: 'photos', name: 'photos', size: '420 GB' },
  { id: 'documents', name: 'documents', size: '12 GB' },
] as const

/** Which machine an app runs on, and which data it needs. */
export const runsOn: Readonly<Record<string, { guest: string; libraries: readonly string[] }>> = {
  nginx: { guest: '101', libraries: [] },
  paperless: { guest: '102', libraries: ['documents'] },
  'open-webui': { guest: '102', libraries: [] },
  jellyfin: { guest: '102', libraries: ['media'] },
  immich: { guest: '102', libraries: ['photos'] },
  adguard: { guest: '120', libraries: [] },
}

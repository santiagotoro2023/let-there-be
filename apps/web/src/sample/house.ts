import type { Category } from '../app/categories'
import { useAdded } from './added'
import { catalogue } from './catalogue'
import { useViewer } from '../app/session'
import { rightOf, useRoles } from './people'
import { useScenario } from './scenario'
import { createStore } from '../app/store'
import { useTasks } from './tasks'

/*
 * One made-up house for the clickable design of phase 1. Nothing here is measured. Deleted at the
 * end of phase 2 (docs/ARCHITECTURE.md, folders).
 */

export interface SampleApp {
  id: string
  name: string
  category: Category
  address: string
  version: string
  /** Still being installed. */
  installing?: boolean
}

export const apps: readonly SampleApp[] = [
  {
    id: 'proxmox',
    name: 'Proxmox',
    category: 'machines',
    address: 'pve.example.ch',
    version: '9.1.4',
  },
  {
    id: 'nginx',
    name: 'NGINX',
    category: 'sites',
    address: 'gateway.example.ch',
    version: '1.29.4',
  },
  {
    id: 'paperless',
    name: 'Paperless-ngx',
    category: 'documents',
    address: 'documents.example.ch',
    version: '2.20.3',
  },
  {
    id: 'ollama',
    name: 'Ollama',
    category: 'ai',
    address: 'chat.example.ch',
    version: '0.14.1',
  },
  {
    id: 'jellyfin',
    name: 'Jellyfin',
    category: 'media',
    address: 'films.example.ch',
    version: '10.11.5',
  },
  {
    id: 'immich',
    name: 'Immich',
    category: 'files',
    address: 'photos.example.ch',
    version: '2.4.1',
  },
  {
    id: 'adguard',
    name: 'AdGuard Home',
    category: 'network',
    address: 'dns.example.ch',
    version: '0.107.71',
  },
]

export interface SampleProblem {
  id: string
  app: string
  kind: 'silent' | 'certificate'
  /** When it started. */
  minutesAgo: number
}

export const problems: readonly SampleProblem[] = [
  { id: 'silent', app: 'immich', kind: 'silent', minutesAgo: 14 },
  { id: 'certificate', app: 'paperless', kind: 'certificate', minutesAgo: 190 },
]

export interface SampleEvent {
  id: string
  person: string
  app: string
  kind: 'started' | 'backup' | 'document' | 'site' | 'installed'
  thing: string
  minutesAgo: number
}

export const events: readonly SampleEvent[] = [
  {
    id: '1',
    person: 'Anna',
    app: 'paperless',
    kind: 'document',
    thing: 'Stromrechnung Dezember',
    minutesAgo: 6,
  },
  { id: '2', person: 'Marco', app: 'proxmox', kind: 'started', thing: 'build-01', minutesAgo: 48 },
  {
    id: '3',
    person: 'Marco',
    app: 'nginx',
    kind: 'site',
    thing: 'films.example.ch',
    minutesAgo: 130,
  },
  { id: '4', person: '', app: 'proxmox', kind: 'backup', thing: 'photos', minutesAgo: 512 },
]

const minute = 60
const now = Math.floor(Date.now() / 1000 / minute) * minute
/** The last two hours, one value per minute. */
export const loadTimes = Array.from({ length: 120 }, (_, i) => now - (119 - i) * minute)
const wave = (base: number, size: number, speed: number) =>
  loadTimes.map((_, i) =>
    Math.round(base + size * Math.sin(i / speed) + size * 0.4 * Math.sin(i / 2.3)),
  )
export const load = { processor: wave(22, 9, 14), memory: wave(58, 3, 30) }

export const person = { name: 'Marco', role: 'owner' as const }

const changed = createStore<Readonly<Record<string, Partial<SampleApp>>>>({})
export const changeApp = (id: string, change: Partial<SampleApp>): void => {
  changed.set((all) => ({ ...all, [id]: { ...all[id], ...change } }))
}
const gone = createStore<readonly string[]>([])
/** Gives back the way to undo it. */
export function disconnectApp(id: string): () => void {
  gone.set((all) => [...all, id])
  return () => {
    gone.set((all) => all.filter((other) => other !== id))
  }
}

const none: readonly never[] = []

/** What exists in the chosen state. */
export function useHouse() {
  const scenario = useScenario()
  const first = scenario === 'first'
  const tasks = useTasks()
  const { me, role, admin } = useViewer()
  const rights = useRoles()
  const installed = tasks.flatMap(({ app, name, address, state }): SampleApp[] => {
    const entry = catalogue.find(({ id }) => id === app)
    if (!entry || state === 'failed') return []
    const installing = state === 'running'
    return [{ id: app, name, address, category: entry.category, version: '1.0.0', installing }]
  })
  const installations = tasks.flatMap(({ app, name, state }): SampleEvent[] =>
    state === 'done'
      ? [
          {
            id: `installed-${app}`,
            person: me.displayName,
            app,
            kind: 'installed',
            thing: name,
            minutesAgo: 0,
          },
        ]
      : [],
  )
  const changes = changed.use()
  const disconnected = gone.use()
  const connected = useAdded().map((app): SampleApp => ({ ...app, version: '' }))
  const extra = [...connected, ...installed]
  const all = [
    ...(first ? none : apps.filter(({ id }) => !extra.some((app) => app.id === id))),
    ...extra,
  ]
    .filter(({ id }) => !disconnected.includes(id))
    .map((app): SampleApp => ({ ...app, ...changes[app.id] }))
  // Nobody learns from a list, a number or a name that there is more than they may see.
  const groups = role === 'member' ? (['family'] as const) : []
  const may = (app: string) => rightOf({ role, groups }, app, rights).level !== 'none'
  return {
    scenario,
    apps: all.filter(({ id }) => may(id)),
    /** For those who hand out rights. */
    allApps: all,
    /** Others hear about it when it touches them: a certificate that still works does not. */
    problems:
      scenario === 'problems'
        ? problems.filter(({ app, kind }) => may(app) && (admin || kind === 'silent'))
        : none,
    events: [...installations, ...(first ? none : events)].filter(({ app }) => may(app)),
    appOf: (id: string) => all.find((app) => app.id === id),
  }
}

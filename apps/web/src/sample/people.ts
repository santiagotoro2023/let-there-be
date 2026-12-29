import { createStore } from './store'

export const roleIds = ['owner', 'admin', 'member', 'guest'] as const
export type RoleId = (typeof roleIds)[number]

/** From little to much, as in docs/SECURITY.md section 4. */
export const levels = ['none', 'see', 'use', 'manage'] as const
export type Level = (typeof levels)[number]
type Rights = Readonly<Record<string, Level>>

export interface Person {
  id: string
  name: string
  role: RoleId
  groups: readonly 'family'[]
  factor: 'passkey' | 'code' | 'none'
  /** Minutes since the last sign-in. Undefined: never. */
  seen?: number
  state: 'active' | 'blocked' | 'invited'
}

const people = createStore<readonly Person[]>([
  {
    id: 'marco',
    name: 'Marco',
    role: 'owner',
    groups: [],
    factor: 'passkey',
    seen: 2,
    state: 'active',
  },
  {
    id: 'anna',
    name: 'Anna',
    role: 'member',
    groups: ['family'],
    factor: 'none',
    seen: 95,
    state: 'active',
  },
  {
    id: 'luca',
    name: 'Luca',
    role: 'member',
    groups: ['family'],
    factor: 'code',
    seen: 1300,
    state: 'active',
  },
  {
    id: 'nina',
    name: 'Nina',
    role: 'guest',
    groups: [],
    factor: 'none',
    seen: 60 * 24 * 12,
    state: 'active',
  },
])
export const usePeople = people.use

export const changePerson = (id: string, change: Partial<Person>): void => {
  people.set((all) => all.map((person) => (person.id === id ? { ...person, ...change } : person)))
}
export const removePerson = (id: string): void => {
  people.set((all) => all.filter((person) => person.id !== id))
}
export const restorePeople = people.set
export const getPeople = people.get

export const invite = (person: Pick<Person, 'name' | 'role' | 'groups'>): void => {
  const id = `${person.name.toLowerCase()}-${String(people.get().length)}`
  people.set((all) => [...all, { ...person, id, factor: 'none', state: 'invited' }])
}

/** Who can be given rights one app at a time. */
export type Holder = 'member' | 'guest' | 'family'

const roles = createStore<Record<Holder, Rights>>({
  member: { jellyfin: 'use' },
  guest: { jellyfin: 'see' },
  family: { paperless: 'use', immich: 'use', 'open-webui': 'use' },
})
export const useRoles = roles.use
export const changeRole = (role: Holder, app: string, level: Level): void => {
  roles.set((all) => ({ ...all, [role]: { ...all[role], [app]: level } }))
}

export interface Right {
  level: Level
  from: 'role' | 'group'
}

/** What somebody may do with an app and why. Role and groups are added together. */
export function rightOf(
  { role, groups }: Pick<Person, 'role' | 'groups'>,
  app: string,
  all: Record<Holder, Rights>,
): Right {
  if (role === 'owner' || role === 'admin') return { level: 'manage', from: 'role' }
  const byRole = all[role][app] ?? 'none'
  const byGroup = groups.includes('family') ? (all.family[app] ?? 'none') : 'none'
  return levels.indexOf(byGroup) > levels.indexOf(byRole)
    ? { level: byGroup, from: 'group' }
    : { level: byRole, from: 'role' }
}

/** The eyes of a person or a role that are only being borrowed. */
export interface TriedOn {
  name: string
  role: RoleId
  groups: Person['groups']
}

/** Who looks at the prototype. */
const viewer = createStore<{ person: string; as?: TriedOn }>({
  person: sessionStorage.getItem('let-there-be.person') ?? 'marco',
})
export const signInAs = (person: string): void => {
  sessionStorage.setItem('let-there-be.person', person)
  viewer.set({ person })
}
export const viewAs = (as: TriedOn): void => {
  viewer.set(({ person }) => ({ person, as }))
}
export const stopViewingAs = (): void => {
  viewer.set(({ person }) => ({ person }))
}

export function useViewer() {
  const { person: id, as } = viewer.use()
  const all = usePeople()
  const rights = useRoles()
  const person = all.find((one) => one.id === id) ?? all[0]
  if (!person) throw new Error('The prototype needs at least one person.')
  const seen = as ?? person
  return {
    person,
    as,
    role: seen.role,
    admin: seen.role === 'owner' || seen.role === 'admin',
    levelOf: (app: string): Level => rightOf(seen, app, rights).level,
  }
}

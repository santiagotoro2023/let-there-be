import type { Grant, Person, Role } from '@let-there-be/shared'
import { call } from '../server/api'
import { askAgain } from '../server/queries'

/** The shortcuts of docs/SECURITY.md section 4, from little to much. */
export const levels = ['none', 'see', 'use', 'manage'] as const
export type Level = (typeof levels)[number]

export type Holder = { roleId: string } | { groupId: string } | { userId: string }

const holds = (grant: Grant, holder: Holder): boolean =>
  Object.entries(holder).every(([key, id]) => grant[key as keyof Grant] === id)

/** The grants that a shortcut stands for: the whole app, one of the three words. */
const shortcuts = (grants: readonly Grant[], holder: Holder, app: string) =>
  grants.filter(
    (grant) =>
      holds(grant, holder) &&
      grant.app === app &&
      grant.area === null &&
      grant.object === null &&
      grant.effect === 'allow' &&
      levels.some((level) => level === grant.action),
  )

export const levelOf = (grants: readonly Grant[], holder: Holder, app: string): Level => {
  const places = shortcuts(grants, holder, app).map(({ action }) => levels.indexOf(action as Level))
  return levels[Math.max(0, ...places)] ?? 'none'
}

/** First gives, then takes: a lost connection in between leaves more, never less. */
export async function setLevel(
  grants: readonly Grant[],
  holder: Holder,
  app: string,
  level: Level,
): Promise<void> {
  const before = shortcuts(grants, holder, app)
  try {
    if (level !== 'none' && !before.some(({ action }) => action === level)) {
      await call('POST', '/grants', { ...holder, app, action: level, effect: 'allow' })
    }
    for (const { id, action } of before) {
      if (action !== level) await call('DELETE', `/grants/${id}`)
    }
  } finally {
    await askAgain('/roles')
  }
}

export interface Reason {
  level: Level
  /** Where the largest one comes from. */
  from: { kind: 'role' | 'group' | 'person'; id: string }
}

/** What somebody may do with an app, and why. Everything is added together. */
export function reasonFor(
  { id, roleId, groupIds }: Pick<Person, 'id' | 'roleId' | 'groupIds'>,
  { base }: Pick<Role, 'base'>,
  grants: readonly Grant[],
  app: string,
): Reason {
  const byRole = { kind: 'role', id: roleId } as const
  if (base === 'owner' || base === 'admin') return { level: 'manage', from: byRole }
  const all: Reason[] = [
    { level: levelOf(grants, { roleId }, app), from: byRole },
    ...groupIds.map((groupId): Reason => ({
      level: levelOf(grants, { groupId }, app),
      from: { kind: 'group', id: groupId },
    })),
    { level: levelOf(grants, { userId: id }, app), from: { kind: 'person', id } },
  ]
  return all.reduce((most, one) =>
    levels.indexOf(one.level) > levels.indexOf(most.level) ? one : most,
  )
}

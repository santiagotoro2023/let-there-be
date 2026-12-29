import type { Group, Person, Role } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { call } from '../../server/api'
import { askAgain } from '../../server/queries'
import { useProblems } from '../../app/problems'
import { toast } from '../../ui'

export type PersonChange = Partial<Pick<Person, 'roleId' | 'groupIds' | 'state'>>

/** What can be done to a person from the list and from their page. */
export function usePersonActions() {
  const { t } = useTranslation()
  const { attempt } = useProblems()
  const change = ({ id, displayName }: Person, next: PersonChange) =>
    attempt(t('users.notChanged', { name: displayName }), async () => {
      await call('PATCH', `/people/${id}`, next)
      await askAgain('/people')
    })
  return {
    change,
    /** At once, because it can be taken back. */
    block: async (person: Person): Promise<void> => {
      const { state, displayName: name } = person
      const next = state === 'blocked' ? 'active' : 'blocked'
      if (!(await change(person, { state: next }))) return
      toast.done(t(`users.now.${next}`, { name }), {
        ...(next === 'blocked' && { description: t('users.blockedText') }),
        undo: () => void change(person, { state }),
      })
    },
  }
}

/** The four built-in roles have translated names, copies have their own. */
export function useNames() {
  const { t } = useTranslation()
  return {
    roleName: ({ name, base }: Pick<Role, 'name' | 'base'>): string =>
      name ?? t(`roles.names.${base}`),
    groupNames: (ids: readonly string[], groups: readonly Group[]): string =>
      groups
        .filter(({ id }) => ids.includes(id))
        .map(({ name }) => name)
        .join(', '),
  }
}

export const minutesSince = (time: string): number => (Date.now() - Date.parse(time)) / 60_000

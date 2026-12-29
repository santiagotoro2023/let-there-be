import { useTranslation } from 'react-i18next'
import { changePerson, type Person } from '../../sample/people'
import { toast } from '../../ui'

/** Blocks somebody, or lets them in again. At once, because it can be taken back. */
export function useBlock(): (person: Person) => void {
  const { t } = useTranslation()
  return ({ id, name, state }) => {
    const next = state === 'blocked' ? 'active' : 'blocked'
    changePerson(id, { state: next })
    toast.done(t(`users.now.${next}`, { name }), {
      ...(next === 'blocked' && { description: t('users.blockedText') }),
      undo: () => {
        changePerson(id, { state })
      },
    })
  }
}

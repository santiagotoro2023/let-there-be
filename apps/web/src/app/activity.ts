import type { ActivityEntry, OwnActivity } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useApps } from './apps'
import { deviceName } from './device'

/** The words for one line of the activity log. */
export function useActivityWords() {
  const { t } = useTranslation()
  const { appOf } = useApps()

  const appName = (id: string | null) => (id === null ? 'Let There Be' : (appOf(id)?.name ?? id))
  const kindName = (kind: string) =>
    t(`activity.kinds.${kind as OwnActivity | 'ollama.model.load'}`)
  const personName = ({ person, from, proposedBy }: ActivityEntry) => {
    if (person && proposedBy) {
      return t('activity.proposed', { name: person.name, model: proposedBy })
    }
    if (person) return person.name
    return from === 'app' || from === 'console' ? t('home.byItself') : t('activity.unknown')
  }
  const yesOrNo = (value: unknown) => t(value === true ? 'activity.yes' : 'activity.no')

  /** What it was changed to: name and value of each line, in words. */
  const detailsOf = ({ details }: ActivityEntry): { name: string; value: string }[] =>
    Object.entries(details).map(([key, value]) => {
      const text = String(value)
      switch (key) {
        case 'builtInRole':
          return { name: t('users.role'), value: t(`roles.names.${text as 'owner'}`) }
        case 'role':
          return { name: t('users.role'), value: text }
        case 'newName':
          return { name: t('activity.newName'), value: text }
        case 'groups':
          return { name: t('users.groups'), value: text || t('activity.noGroups') }
        case 'factorDemanded':
          return { name: t('roles.factor'), value: yesOrNo(value) }
        case 'home':
        case 'vpn':
          return { name: t(`networks.zones.${key}`), value: text || t('activity.nothing') }
        case 'zone':
          return { name: t('activity.zone'), value: t(`networks.zones.${text as 'home'}`) }
        case 'watch':
          return { name: t('activity.watch'), value: yesOrNo(value) }
        case 'open':
          return { name: t('activity.open'), value: yesOrNo(value) }
        case 'secondFactor':
          return { name: t('users.factor'), value: t(`activity.factor.${text as 'role'}`) }
        case 'dangerous':
        case 'administration':
        case 'consoles':
          return { name: t(`networks.extras.${key}`), value: yesOrNo(value) }
        case 'ownerSignIn':
          return { name: t('networks.owner'), value: t(`networks.ownerWays.${text as 'any'}`) }
        case 'idleHours':
          return { name: t('networks.idle'), value: t('activity.hours', { count: Number(value) }) }
        case 'app':
          return { name: t('activity.app'), value: appName(text) }
        case 'model':
          return { name: t('activity.model'), value: text }
        case 'action':
          return { name: t('activity.right'), value: t(`activity.rights.${text as 'see'}`, text) }
        case 'effect':
          return { name: t('activity.effect'), value: t(`activity.effects.${text as 'allow'}`) }
        case 'device':
          return {
            name: t('activity.device'),
            value: deviceName(text) || t('account.unknownDevice'),
          }
        default:
          return { name: key, value: text }
      }
    })
  return { appName, kindName, personName, detailsOf }
}

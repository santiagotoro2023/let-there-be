import type { ownAlerts, PreferenceKey } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { categories, type Category } from '../../app/categories'
import { actionKeys, goTo, type Action } from '../../app/keys'
import { usePages } from '../../app/pages'
import type { Preferences } from '../../app/preferences'
import { accents } from '../../art/accent'
import { isOwnPicture } from '../../art/pictures'
import { hourIn, useLocale } from '../../i18n/format'
import { readLayout } from '../home/layout'

/** Names of fonts are the same in every language. */
export const fontNames = {
  ...{ oswald: 'Oswald', antonio: 'Antonio', archivo: 'Archivo Narrow', mona: 'Mona Sans' },
  ...{ inter: 'Inter', source: 'Source Sans', atkinson: 'Atkinson Hyperlegible' },
} as const

/** What an alert can be about. */
type Kind = (typeof ownAlerts)[number]
export const alertKinds = [
  ...(['silent', 'certificate', 'certificate_ends', 'certificate_failed', 'task_failed'] as const),
] as const satisfies Kind[]
/** Only admins ever get these. */
export const adminAlertKinds = [
  'job_failed',
  'backup_old',
  'update_new',
  'agent_old',
] as const satisfies Kind[]

/** Everything people can arrange, in the order in which it is shown. */
export const settingKeys = [
  'accent',
  'background',
  'strength',
  'density',
  'size',
  'textSize',
  'clock',
  'heading',
  'font',
  'cards',
  'corners',
  'grain',
  'motion',
  'wide',
  'looks',
  'railNames',
  'railOrder',
  'railHidden',
  'railPins',
  'railOpen',
  'railGroups',
  'ownApps',
  'widgets',
  'homes',
  'favourites',
  'closedHints',
  'lists',
  'start',
  'keys',
  'singleKeys',
  'alertsFor',
  'quietHours',
  'words',
] as const satisfies readonly PreferenceKey[]

/** What can open first, in words. */
export function useStartName() {
  const { t } = useTranslation()
  const { appOf } = useApps()
  return (start: string): string => {
    if (start === 'alerts' || start === 'activity') return t(`${start}.title`)
    const app = start.startsWith('app:') ? appOf(start.slice(4)) : undefined
    return app?.name ?? t('home.title')
  }
}

/** How each setting is called, and what it is set to, in words. */
export function useSettingWords() {
  const { t } = useTranslation()
  const { appOf } = useApps()
  const startName = useStartName()
  const locale = useLocale()
  const pages = usePages()
  const pageName = (id: string) => pages.find((page) => page.id === id)?.title
  const nameOf = (key: PreferenceKey): string => t(`appearance.${key}`)
  const groupName = (id: string, { railGroups }: Preferences): string =>
    railGroups.find((group) => group.id === id)?.name ??
    (id in categories ? t(`category.${id as Category}`) : '')
  const valueOf = (key: PreferenceKey, all: Preferences): string => {
    const list = (names: readonly string[]) =>
      names.length > 0 ? names.join(', ') : t('appearance.standard')
    switch (key) {
      case 'accent':
        return all.accent in accents
          ? t(`appearance.accents.${all.accent as keyof typeof accents}`)
          : all.accent
      case 'background':
        if (all.background === 'daily') return t('appearance.daily')
        if (isOwnPicture(all.background)) return t('appearance.ownPicture')
        return all.background === 'none'
          ? t('appearance.noPicture')
          : t(`appearance.pictures.${all.background}`)
      case 'strength':
        return t(`appearance.strengths.${all.strength}`)
      case 'density':
        return t(`appearance.densities.${all.density}`)
      case 'size':
        return `${all.size}%`
      case 'heading':
        return fontNames[all.heading]
      case 'font':
        return fontNames[all.font]
      case 'cards':
        return t(`appearance.cardStyles.${all.cards}`)
      case 'textSize':
        return t(`appearance.textSizes.${all.textSize}`)
      case 'clock':
        return t(`appearance.clocks.${all.clock}`)
      case 'corners':
        return t(`appearance.cornerStyles.${all.corners}`)
      case 'railOrder':
        return list(
          all.railOrder
            .filter((id) => id in categories || all.railGroups.some((group) => group.id === id))
            .map((id) => groupName(id, all)),
        )
      case 'railHidden':
        return all.railHidden.length > 0
          ? list(all.railHidden.map((id) => groupName(id, all)))
          : t('appearance.nothing')
      case 'railPins': {
        // Of an app that is not there (for them), only that person could know the ID.
        const names = all.railPins.flatMap((id) => pageName(id) ?? appOf(id)?.name ?? [])
        return names.length > 0 ? list(names) : t('appearance.nothing')
      }
      case 'railOpen':
        return all.railOpen.length > 0
          ? list(all.railOpen.map((id) => groupName(id, all)))
          : t('appearance.nothing')
      case 'favourites': {
        const names = all.favourites.flatMap((one) => {
          const [id = ''] = one.split(' ', 1)
          if (one === 'action:add') return t('apps.add')
          if (one === 'action:shortcuts') return t('help.showShortcuts')
          return pageName(one) ?? (id.startsWith('app:') ? (appOf(id.slice(4))?.name ?? []) : [])
        })
        return names.length > 0 ? list(names) : t('appearance.nothing')
      }
      case 'closedHints':
        return all.closedHints.length > 0 ? String(all.closedHints.length) : t('appearance.nothing')
      case 'railGroups':
        return list(all.railGroups.map(({ id }) => groupName(id, all)))
      case 'ownApps':
        return list(
          Object.entries(all.ownApps).flatMap(([id, { name }]) => name ?? appOf(id)?.name ?? []),
        )
      case 'widgets':
        // An emptied Home is a choice as well.
        if (all.widgets?.length === 0) return t('appearance.nothing')
        return list((readLayout(all.widgets) ?? []).map(({ kind }) => t(`home.widget.${kind}`)))
      case 'start':
        return startName(all.start)
      case 'keys': {
        const changed = Object.keys(all.keys).flatMap((id) => {
          if (id in actionKeys) return t(`help.keys.${id as Action}`)
          const place = id.slice(goTo('').length)
          return place.startsWith('app:')
            ? (appOf(place.slice(4))?.name ?? [])
            : groupName(place, all) || []
        })
        return list(changed)
      }
      case 'alertsFor':
        return list(
          Object.keys(all.alertsFor).flatMap((id) => {
            const [what, which = ''] = id.split(/:(.*)/)
            if (what === 'app') return appOf(which)?.name ?? []
            const kind = [...alertKinds, ...adminAlertKinds].find((one) => one === which)
            return kind ? t(`myAlerts.kind.${kind}`) : []
          }),
        )
      case 'quietHours': {
        const { on, from, to } = all.quietHours
        return on ? `${hourIn(locale, from)}–${hourIn(locale, to)}` : t('appearance.off')
      }
      case 'lists':
        return list(
          Object.keys(all.lists).flatMap((id) =>
            id === 'users'
              ? t('settings.pages.users')
              : id === 'activity'
                ? t('activity.title')
                : [],
          ),
        )
      case 'words':
        // The texts themselves could be long. How many there are says enough.
        return t('words.count', { count: Object.values(all.words).flatMap(Object.keys).length })
      case 'looks':
        return all.looks.length > 0
          ? list(all.looks.map(({ name }) => name))
          : t('appearance.nothing')
      case 'homes':
        return all.homes.length > 0
          ? list(all.homes.map(({ name }) => name))
          : t('appearance.nothing')
      default:
        return t(all[key] ? 'appearance.on' : 'appearance.off')
    }
  }
  return { nameOf, valueOf }
}

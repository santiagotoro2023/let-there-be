import type { PreferenceKey } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { useApps } from '../../app/apps'
import { categories, type Category } from '../../app/categories'
import type { Preferences } from '../../app/preferences'
import { accents } from '../../art/accent'
import { readLayout } from '../home/layout'

/** Everything people can arrange, in the order in which it is shown. */
export const settingKeys = [
  'accent',
  'background',
  'strength',
  'density',
  'textSize',
  'clock',
  'corners',
  'grain',
  'motion',
  'wide',
  'railNames',
  'railOrder',
  'railHidden',
  'railPins',
  'railGroups',
  'ownApps',
  'widgets',
  'homes',
] as const satisfies readonly PreferenceKey[]

/** How each setting is called, and what it is set to, in words. */
export function useSettingWords() {
  const { t } = useTranslation()
  const { appOf } = useApps()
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
        return all.background === 'none'
          ? t('appearance.noPicture')
          : t(`appearance.pictures.${all.background}`)
      case 'strength':
        return t(`appearance.strengths.${all.strength}`)
      case 'density':
        return t(`appearance.densities.${all.density}`)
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
        const names = all.railPins.flatMap((id) => appOf(id)?.name ?? [])
        return names.length > 0 ? list(names) : t('appearance.nothing')
      }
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

import type { PreferenceKey } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { categories, type Category } from '../../app/categories'
import type { Preferences } from '../../app/preferences'
import { accents } from '../../art/accent'
import { widgets } from '../../widgets/registry'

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
  'widgets',
] as const satisfies readonly PreferenceKey[]

/** How each setting is called, and what it is set to, in words. */
export function useSettingWords() {
  const { t } = useTranslation()
  const nameOf = (key: PreferenceKey): string => t(`appearance.${key}`)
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
            .filter((id) => id in categories)
            .map((id) => t(`category.${id as Category}`)),
        )
      case 'widgets':
        // An emptied Home is a choice as well.
        if (all.widgets?.length === 0) return t('appearance.nothing')
        return list(
          (all.widgets ?? []).flatMap(({ id }) =>
            id in widgets ? t(`home.widget.${widgets[id as keyof typeof widgets].title}`) : [],
          ),
        )
      default:
        return t(all[key] ? 'appearance.on' : 'appearance.off')
    }
  }
  return { nameOf, valueOf }
}

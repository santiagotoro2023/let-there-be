import { useTranslation } from 'react-i18next'
import { settingsGroups, settingsIcons } from '../pages/settings/pages'
import type { IconName } from '../ui'
import { useViewer } from './session'

export interface Page {
  /** `page:users`, also as a pin and as a favourite. */
  id: string
  title: string
  second?: string
  icon: IconName
  to: string
}

/** The pages this person has, besides those of their apps. */
export function usePages(): readonly Page[] {
  const { t } = useTranslation()
  const { admin } = useViewer()
  return [
    { id: 'page:home', title: t('home.title'), icon: 'home', to: '/' },
    { id: 'page:apps', title: t('apps.title'), icon: 'grid-3x3', to: '/apps' },
    { id: 'page:alerts', title: t('alerts.title'), icon: 'bell', to: '/alerts' },
    { id: 'page:activity', title: t('activity.title'), icon: 'bulletlist', to: '/activity' },
    ...settingsGroups
      .filter(({ id }) => admin || id === 'you')
      .flatMap(({ pages }) =>
        pages.map((page) => ({
          id: `page:${page}`,
          title: t(`settings.pages.${page}`),
          second: t('settings.title'),
          icon: settingsIcons[page],
          to: `/settings/${page}`,
        })),
      ),
  ]
}

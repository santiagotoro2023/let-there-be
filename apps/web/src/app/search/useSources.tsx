import { useTranslation } from 'react-i18next'
import { settingsGroups, settingsIcons } from '../../pages/settings/pages'
import { shortAddress, useApps } from '../apps'
import { categories } from '../categories'
import { openShortcuts } from '../help/open'
import { shownKeys, useKeys } from '../keys'
import { useViewer } from '../session'
import type { Entry } from './find'

export interface Source {
  id: string
  title: string
  entries: readonly Entry[]
  /** Milliseconds until it answers. Pages and actions are there at once. */
  after: number
}

/** Everything the search looks through, only with what the person may see. */
export function useSources(): readonly Source[] {
  const { t } = useTranslation()
  const { apps } = useApps()
  const { admin } = useViewer()
  const { keyFor } = useKeys()

  const pages: Entry[] = [
    { id: 'home', title: t('home.title'), icon: 'home', keys: shownKeys(keyFor('home')), to: '/' },
    { id: 'apps', title: t('apps.title'), icon: 'grid-3x3', to: '/apps' },
    { id: 'alerts', title: t('alerts.title'), icon: 'bell', to: '/alerts' },
    { id: 'activity', title: t('activity.title'), icon: 'bulletlist', to: '/activity' },
    ...settingsGroups
      .filter(({ id }) => admin || id === 'you')
      .flatMap(({ pages: inside }) =>
        inside.map((page) => ({
          id: page,
          title: t(`settings.pages.${page}`),
          second: t('settings.title'),
          icon: settingsIcons[page],
          to: `/settings/${page}`,
        })),
      ),
  ]
  const actions: Entry[] = [
    ...(admin ? [{ id: 'add', title: t('apps.add'), icon: 'plus' as const, to: '/add' }] : []),
    {
      id: 'shortcuts',
      title: t('help.showShortcuts'),
      icon: 'keyboard',
      keys: shownKeys(keyFor('shortcuts')),
      run: openShortcuts,
    },
  ]

  return [
    { id: 'pages', title: t('search.pages'), entries: pages, after: 0 },
    {
      id: 'apps',
      title: t('apps.title'),
      after: 0,
      entries: [
        ...apps.map(({ id, name, category, address }) => ({
          id,
          title: name,
          second: t(`category.${category}`),
          words: shortAddress(address),
          icon: categories[category].icon,
          to: `/a/${id}`,
          original: address,
        })),
        ...(admin
          ? apps.map(({ id, name }): Entry => ({
              id: `${id} settings`,
              title: `${name}: ${t('settings.title')}`,
              icon: 'sliders',
              to: `/a/${id}/settings`,
            }))
          : []),
      ],
    },
    { id: 'actions', title: t('ui.actions'), entries: actions, after: 0 },
  ]
}

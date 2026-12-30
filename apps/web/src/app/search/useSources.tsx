import { useTranslation } from 'react-i18next'
import { shortAddress, useApps } from '../apps'
import { categories } from '../categories'
import { openShortcuts } from '../help/open'
import { changeHelper } from '../helper/open'
import { shownKeys, useKeys } from '../keys'
import { usePages } from '../pages'
import { useViewer } from '../session'
import { pinId } from '../sidebar/arrange'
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
  const { admin, me } = useViewer()
  const { helper } = me
  const { keyFor } = useKeys()

  const pages = usePages().map((page): Entry => ({
    ...page,
    keys: page.to === '/' ? shownKeys(keyFor('home')) : undefined,
  }))
  const actions: Entry[] = [
    ...(admin
      ? [{ id: 'action:add', title: t('apps.add'), icon: 'plus' as const, to: '/add' }]
      : []),
    ...(helper
      ? [
          {
            id: 'action:helper',
            title: t('help.keys.helper'),
            icon: 'robot' as const,
            keys: shownKeys(keyFor('helper')),
            run: () => {
              changeHelper({ open: true })
            },
          },
        ]
      : []),
    {
      id: 'action:shortcuts',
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
          id: pinId(id),
          title: name,
          second: t(`category.${category}`),
          words: shortAddress(address),
          icon: categories[category].icon,
          to: `/a/${id}`,
          original: address,
        })),
        ...(admin
          ? apps.map(({ id, name }): Entry => ({
              id: `${pinId(id)} settings`,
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

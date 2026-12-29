import type { App } from '@let-there-be/shared'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import type { MenuGroups } from '../../ui'
import { usePreferenceState } from '../preferences'
import { useViewer } from '../session'
import type { Asked } from './asked'
import { pinApp, showGroup } from './change'

interface Place {
  /** The group, unless it is a pin. */
  group?: string
  /** The page, if this is one, as `page:<id>`. */
  page?: { id: string; to: string }
  /** The app, if this place stands for one alone. */
  app?: App | undefined
  /** Whether the name shown is that of the app. */
  isNamedByApp: boolean
}

/** What a right-click on a place of the sidebar offers (docs/SCREENS.md, Sidebar). */
export function useEntryMenu(ask: (asked: Asked) => void): (place: Place) => MenuGroups {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { admin } = useViewer()
  const { isLocked } = usePreferenceState()
  return ({ group, app, page, isNamedByApp }) => {
    const byApp = app && isNamedByApp
    const pin = group ? undefined : (page?.id ?? app?.id)
    const all: MenuGroups = [
      {
        entries: app
          ? [
              {
                label: t('sidebar.newTab'),
                icon: 'external-link',
                onSelect: () => window.open(`/a/${app.id}`, '_blank', 'noreferrer'),
              },
              {
                label: t('sidebar.original'),
                icon: 'globe',
                onSelect: () => window.open(app.address, '_blank', 'noreferrer'),
              },
            ]
          : page
            ? [
                {
                  label: t('sidebar.newTab'),
                  icon: 'external-link',
                  onSelect: () => window.open(page.to, '_blank', 'noreferrer'),
                },
              ]
            : [],
      },
      {
        entries: [
          ...((page ?? isLocked(byApp ? 'ownApps' : 'railGroups'))
            ? []
            : [
                {
                  label: t('sidebar.renameShort'),
                  icon: 'pencil' as const,
                  onSelect: () => {
                    if (byApp) ask({ what: 'name', of: 'app', id: app.id })
                    else if (group) ask({ what: 'name', of: 'group', id: group })
                  },
                },
              ]),
          ...(byApp && !isLocked('ownApps')
            ? [
                {
                  label: t('sidebar.changeIcon'),
                  icon: 'shapes' as const,
                  onSelect: () => {
                    ask({ what: 'icon', of: 'app', id: app.id })
                  },
                },
              ]
            : group && !isLocked('railGroups')
              ? [
                  {
                    label: t('sidebar.changeIcon'),
                    icon: 'shapes' as const,
                    onSelect: () => {
                      ask({ what: 'icon', of: 'group', id: group })
                    },
                  },
                ]
              : []),
          ...(group && !isLocked('railHidden')
            ? [
                {
                  label: t('sidebar.hide'),
                  icon: 'eye-off' as const,
                  onSelect: () => {
                    showGroup(group, false)
                  },
                },
              ]
            : []),
          ...(pin !== undefined && !isLocked('railPins')
            ? [
                {
                  label: t('sidebar.unpin'),
                  icon: 'close' as const,
                  onSelect: () => {
                    pinApp(pin, false)
                  },
                },
              ]
            : []),
        ],
      },
      {
        entries: [
          ...(app && admin
            ? [
                {
                  label: t('sidebar.appSettings'),
                  icon: 'gear' as const,
                  onSelect: () =>
                    void navigate({ to: '/a/$app/settings', params: { app: app.id } }),
                },
              ]
            : []),
          {
            label: t('sidebar.customise'),
            icon: 'sliders',
            onSelect: () => void navigate({ to: '/settings/$page', params: { page: 'sidebar' } }),
          },
        ],
      },
    ]
    return all.filter(({ entries }) => entries.length > 0)
  }
}

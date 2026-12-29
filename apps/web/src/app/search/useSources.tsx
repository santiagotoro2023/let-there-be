import { useTranslation } from 'react-i18next'
import { settingsGroups, settingsIcons } from '../../pages/settings/pages'
import { useChats } from '../../sample/chats'
import { useDocuments } from '../../sample/documents'
import { films } from '../../sample/films'
import { useHouse } from '../../sample/house'
import { useGuests } from '../../sample/lab'
import { useViewer } from '../../sample/people'
import { useSites } from '../../sample/sites'
import { services } from '../../services/registry'
import { categories } from '../categories'
import { openShortcuts } from '../help/Shortcuts'
import { toggleHelper } from '../helper/context'
import type { Entry } from './find'

export interface Source {
  id: string
  title: string
  entries: readonly Entry[]
  /** Milliseconds until it answers. Pages and actions are there at once. */
  after: number
}

/** Everything the search looks through, only with what the person may see. */
export function useSources(askGuest: (id: string, what: 'shutDown' | 'restart') => void): {
  sources: readonly Source[]
} {
  const { t } = useTranslation()
  const { apps, scenario } = useHouse()
  const { admin } = useViewer()
  const guests = useGuests()
  const sites = useSites()
  const documents = useDocuments()
  const chats = useChats()
  const has = (id: string) => apps.some((app) => app.id === id)

  const pages: Entry[] = [
    { id: 'home', title: t('home.title'), icon: 'home', keys: ['G', 'H'], to: '/' },
    { id: 'alerts', title: t('alerts.title'), icon: 'bell', to: '/alerts' },
    { id: 'activity', title: t('activity.title'), icon: 'bulletlist', to: '/activity' },
    ...(has('proxmox') && admin
      ? ([
          { id: 'hosts', title: t('hosts.title'), icon: 'server', to: '/lab/hosts' },
          { id: 'map', title: t('map.title'), icon: 'shapes', to: '/lab/map' },
        ] as const)
      : []),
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
    ...(admin
      ? [
          { id: 'add', title: t('apps.add'), icon: 'plus' as const, to: '/add' },
          ...(has('proxmox')
            ? guests
                .filter(({ state }) => state === 'running')
                .flatMap(({ id, name }) =>
                  (['restart', 'shutDown'] as const).map((what) => ({
                    id: `${what} ${id}`,
                    title: `${t(`machines.${what}`)}: ${name}`,
                    verb: t(`machines.${what}`),
                    icon: what === 'restart' ? ('reload' as const) : ('power' as const),
                    run: () => {
                      askGuest(id, what)
                    },
                  })),
                )
            : []),
        ]
      : []),
    ...(has('ollama')
      ? [
          {
            id: 'helper',
            title: t('helper.title'),
            icon: 'robot' as const,
            keys: ['Ctrl', 'J'],
            run: toggleHelper,
          },
        ]
      : []),
    {
      id: 'shortcuts',
      title: t('help.shortcuts'),
      icon: 'keyboard',
      keys: ['?'],
      run: openShortcuts,
    },
  ]

  const sources: Source[] = [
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
          icon: categories[category].icon,
          to: `/a/${id}`,
          original: `https://${address}`,
        })),
        ...(admin
          ? apps.flatMap(({ id, name }): Entry[] => [
              ...(id in services
                ? []
                : [
                    {
                      id: `${id} log`,
                      title: `${name}: ${t('progress.log')}`,
                      icon: 'bulletlist' as const,
                      to: `/a/${id}`,
                      view: 'log',
                    },
                  ]),
              {
                id: `${id} settings`,
                title: `${name}: ${t('settings.title')}`,
                icon: 'sliders',
                to: `/a/${id}/settings`,
              },
            ])
          : []),
      ],
    },
    { id: 'actions', title: t('ui.actions'), entries: actions, after: 0 },
  ]
  if (has('proxmox') && admin) {
    sources.push({
      id: 'proxmox',
      title: 'Proxmox',
      after: 120,
      entries: guests.map(({ id, name, kind, host, tags }) => ({
        id,
        title: name,
        second: t('machines.where', { kind: t(`machines.kind.${kind}`, { id }), host }),
        words: tags.join(' '),
        icon: 'server',
        to: `/a/proxmox/vm/${id}`,
      })),
    })
  }
  if (has('nginx') && admin) {
    sources.push({
      id: 'nginx',
      title: 'NGINX',
      after: 200,
      entries: sites.map(({ id, host, port }) => ({
        id,
        title: id,
        second: `${host}:${String(port)}`,
        icon: 'globe',
        to: `/a/nginx/site/${id}`,
        original: `https://${id}`,
      })),
    })
  }
  const player = apps.find(({ id }) => id === 'jellyfin')
  if (player) {
    sources.push({
      id: 'jellyfin',
      title: player.name,
      after: 150,
      entries: (scenario === 'first' ? [] : films).map(({ title, year }) => ({
        id: title,
        title,
        second: String(year),
        words: t('films.title'),
        icon: 'video',
        to: '/a/jellyfin',
        original: `https://${player.address}`,
      })),
    })
  }
  if (has('ollama')) {
    sources.push({
      id: 'ollama',
      title: t('chat.title'),
      after: 250,
      entries: chats.map(({ id, title }) => ({
        id,
        title,
        icon: 'message-text',
        to: `/a/ollama/chat/${id}`,
      })),
    })
  }
  if (has('paperless')) {
    sources.push({
      id: 'paperless',
      title: 'Paperless-ngx',
      after: 700,
      entries: documents.map(({ id, title, sender, tags, text }) => ({
        id,
        title,
        second: sender,
        words: [...tags, ...text].join(' '),
        icon: 'file-text',
        to: `/a/paperless/document/${id}`,
      })),
    })
  }
  return { sources }
}

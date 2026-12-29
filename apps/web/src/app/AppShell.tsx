import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useHouse } from '../sample/house'
import { stopViewingAs, useViewer } from './session'
import { useLive, useLost } from '../server/live'
import { SampleChip } from '../sample/SampleChip'
import { useTasks } from '../sample/tasks'
import { Countdown, useRollbackNews } from '../services/nginx/Countdown'
import { useChange } from '../sample/sites'
import { Menu, OfflineContext } from '../ui'
import { toggleHelper, useHelperOpen } from './helper/context'
import { Helper } from './helper/Helper'
import { HelpMenu } from './help/HelpMenu'
import { PersonMenu } from './account/PersonMenu'
import { openShortcuts } from './help/open'
import { Shortcuts } from './help/Shortcuts'
import { rememberPlace } from './places'
import { openSearch } from './search/open'
import { Search } from './search/Search'
import { Tour } from './tour/Tour'
import { categories, categoryIds } from './categories'
import { accentOf, setPreferences, usePreferences } from './preferences'
import { Rail, Shell, StatusChip, type RailEntry } from './shell'
import { useShortcut } from './shortcuts'

/** One entry of the rail with its shortcut "g" and a letter. */
function Shortcut({ letter, open }: { letter: string; open: () => void }) {
  useShortcut(`g ${letter}`, open)
  return null
}

export function AppShell() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const path = useRouterState({ select: ({ location }) => location.pathname })
  const { background, accent, railNames, railOrder } = usePreferences()
  const { apps, problems } = useHouse()
  const { me, admin, as } = useViewer()
  useLive()
  const lost = useLost()
  const tasks = useTasks()
  const counting = useChange()?.phase === 'countdown' && admin
  useRollbackNews()
  // Without a model there is no trace of the helper.
  const model = apps.some(({ id }) => id === 'ollama')
  const helping = useHelperOpen() && model
  useShortcut(model ? 'ctrl j' : undefined, toggleHelper)
  useEffect(() => {
    rememberPlace(path)
  }, [path])
  const running = tasks.filter(({ state }) => state === 'running').length

  const groups = categoryIds.flatMap((id): (RailEntry & { letter: string })[] => {
    const inside = apps.filter(({ category }) => category === id)
    const first = inside[0]
    if (!first) return []
    const { icon, key } = categories[id]
    const current =
      (id === 'machines' && path.startsWith('/lab/')) ||
      inside.some((app) => path === `/a/${app.id}` || path.startsWith(`/a/${app.id}/`))
    return [
      {
        id,
        movable: true,
        label:
          inside.length > 1
            ? t(`category.${id}`)
            : first.installing
              ? t('progress.running', { name: first.name })
              : first.name,
        icon,
        keys: ['G', key.toUpperCase()],
        letter: key,
        render: (
          <Link
            to="/a/$app"
            params={{ app: first.id }}
            {...(current && { 'aria-current': 'page' as const })}
          />
        ),
        open: () => void navigate({ to: '/a/$app', params: { app: first.id } }),
      },
    ]
  })

  const placeOf = (id: string) => {
    const place = railOrder.indexOf(id)
    return place < 0 ? railOrder.length : place
  }
  groups.sort((one, other) => placeOf(one.id) - placeOf(other.id))

  const home: RailEntry = {
    id: 'home',
    label: t('home.title'),
    icon: 'home',
    keys: ['G', 'H'],
    render: <Link to="/" activeOptions={{ exact: true }} />,
    open: () => void navigate({ to: '/' }),
  }
  const add: RailEntry = {
    id: 'add',
    label: t('apps.add'),
    icon: 'plus',
    render: <Link to="/add" data-tour="add" />,
    open: () => void navigate({ to: '/add' }),
  }

  return (
    <OfflineContext value={lost}>
      <Shortcut letter="h" open={home.open} />
      {groups.map(({ id, letter, open }) => (
        <Shortcut key={id} letter={letter} open={open} />
      ))}
      <Shell
        {...(lost && { trouble: `${t('problems.noServer')} ${t('problems.noServerText')}` })}
        background={background}
        accent={accentOf(accent).fill}
        names={railNames}
        banner={counting && <Countdown />}
        side={helping && <Helper />}
        rail={
          <Rail
            names={railNames}
            onOrder={(ids) => {
              setPreferences({ railOrder: ids })
            }}
            home={<Link to="/" />}
            main={[home, ...groups, ...(admin ? [add] : [])]}
            foot={[
              {
                id: 'search',
                label: t('search.title'),
                icon: 'search',
                keys: ['Ctrl', 'K'],
                render: <button type="button" data-tour="search" onClick={openSearch} />,
                open: openSearch,
              },
              ...(model
                ? [
                    {
                      id: 'helper',
                      label: t('helper.title'),
                      icon: 'robot' as const,
                      keys: ['Ctrl', 'J'],
                      render: (
                        <button type="button" aria-expanded={helping} onClick={toggleHelper} />
                      ),
                      open: toggleHelper,
                    },
                  ]
                : []),
              {
                id: 'alerts',
                label: t('alerts.title'),
                icon: 'bell',
                count: problems.length,
                render: <Link to="/alerts" data-tour="alerts" />,
                open: () => void navigate({ to: '/alerts' }),
              },
              {
                id: 'help',
                label: t('help.title'),
                icon: 'info-box',
                render: <HelpMenu />,
                open: openShortcuts,
              },
              {
                id: 'settings',
                label: t('settings.title'),
                icon: 'gear',
                keys: ['G', ','],
                render: <Link to="/settings" />,
                open: () => void navigate({ to: '/settings' }),
              },
              {
                id: 'person',
                label: me.displayName,
                icon: 'user',
                render: <PersonMenu />,
                open: () => void navigate({ to: '/settings/$page', params: { page: 'account' } }),
              },
            ]}
          />
        }
        status={
          <>
            {as && (
              <StatusChip
                icon="eye"
                onClick={() => {
                  void stopViewingAs()
                }}
              >
                {t('status.viewing', { name: as.name })}
              </StatusChip>
            )}
            <SampleChip />
            {admin && (
              <Menu
                side="top"
                trigger={
                  <StatusChip icon="clock" data-tour="tasks">
                    {running > 0 ? t('status.tasks', { count: running }) : t('status.noTasks')}
                  </StatusChip>
                }
                groups={[
                  ...(tasks.length > 0
                    ? [
                        {
                          entries: tasks.map(({ app, name, state }) => ({
                            label: t(`progress.${state}`, { name }),
                            onSelect: () =>
                              void navigate({ to: '/add/$id/progress', params: { id: app } }),
                          })),
                        },
                      ]
                    : []),
                  {
                    entries: [
                      {
                        label: t('home.action.activity'),
                        icon: 'bulletlist' as const,
                        onSelect: () => void navigate({ to: '/activity' }),
                      },
                    ],
                  },
                ]}
              />
            )}
            {/* Others can do nothing with either of them. */}
            {admin && (
              <>
                <StatusChip
                  icon="home"
                  onClick={() =>
                    void navigate({ to: '/settings/$page', params: { page: 'networks' } })
                  }
                >
                  {t('status.homeNetwork')}
                </StatusChip>
                <StatusChip
                  onClick={() =>
                    void navigate({ to: '/settings/$page', params: { page: 'about' } })
                  }
                >
                  0.1.0
                </StatusChip>
              </>
            )}
          </>
        }
      >
        <Outlet />
      </Shell>
      <Search />
      <Shortcuts />
      <Tour />
    </OfflineContext>
  )
}

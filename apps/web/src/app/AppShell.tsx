import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useHouse } from '../sample/house'
import { stopViewingAs, useViewer } from '../sample/people'
import { SampleChip } from '../sample/SampleChip'
import { useTasks } from '../sample/tasks'
import { Countdown, useRollbackNews } from '../services/nginx/Countdown'
import { useChange } from '../sample/sites'
import { Menu } from '../ui'
import { toggleHelper, useHelperOpen } from './helper/context'
import { Helper } from './helper/Helper'
import { categories, categoryIds } from './categories'
import { accentOf, usePreferences } from './preferences'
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
  const { background, accent, railNames } = usePreferences()
  const { apps, problems } = useHouse()
  const { admin, as } = useViewer()
  const tasks = useTasks()
  const counting = useChange()?.phase === 'countdown' && admin
  useRollbackNews()
  // Without a model there is no trace of the helper.
  const model = apps.some(({ id }) => id === 'ollama')
  const helping = useHelperOpen() && model
  useShortcut(model ? 'ctrl j' : undefined, toggleHelper)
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
    <>
      <Shortcut letter="h" open={home.open} />
      {groups.map(({ id, letter, open }) => (
        <Shortcut key={id} letter={letter} open={open} />
      ))}
      <Shell
        background={background}
        accent={accentOf(accent).fill}
        names={railNames}
        banner={counting && <Countdown />}
        side={helping && <Helper />}
        rail={
          <Rail
            names={railNames}
            home={<Link to="/" />}
            main={[home, ...groups, ...(admin ? [add] : [])]}
            foot={[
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
                id: 'settings',
                label: t('settings.title'),
                icon: 'gear',
                keys: ['G', ','],
                render: <Link to="/settings" />,
                open: () => void navigate({ to: '/settings' }),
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
                  stopViewingAs()
                }}
              >
                {t('status.viewing', { name: as.name })}
              </StatusChip>
            )}
            <SampleChip />
            {admin && tasks.length > 0 && (
              <Menu
                side="top"
                trigger={
                  <StatusChip icon="clock" data-tour="tasks">
                    {running > 0 ? t('status.tasks', { count: running }) : t('status.noTasks')}
                  </StatusChip>
                }
                groups={[
                  {
                    entries: tasks.map(({ app, name, state }) => ({
                      label: t(`progress.${state}`, { name }),
                      onSelect: () =>
                        void navigate({ to: '/add/$id/progress', params: { id: app } }),
                    })),
                  },
                ]}
              />
            )}
            <StatusChip
              icon="home"
              {...(admin && {
                onClick: () =>
                  void navigate({ to: '/settings/$page', params: { page: 'networks' } }),
              })}
            >
              {t('status.homeNetwork')}
            </StatusChip>
            <StatusChip
              {...(admin && {
                onClick: () => void navigate({ to: '/settings/$page', params: { page: 'about' } }),
              })}
            >
              0.1.0
            </StatusChip>
          </>
        }
      >
        <Outlet />
      </Shell>
    </>
  )
}

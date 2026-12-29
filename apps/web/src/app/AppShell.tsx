import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Task } from '@let-there-be/shared'
import { stopViewingAs, useSession, useViewer } from './session'
import { useLive, useLost } from '../server/live'
import { useServer } from '../server/queries'
import { OfflineContext } from '../ui'
import { useAlertList, useAlerts } from './alerts'
import { AppTile, useAppList } from './apps'
import { version } from './version'
import { HelpMenu } from './help/HelpMenu'
import { PersonMenu } from './account/PersonMenu'
import { openShortcuts } from './help/open'
import { Shortcuts } from './help/Shortcuts'
import { laterOn } from './later'
import { rememberPlace } from './places'
import { openSearch } from './search/open'
import { Search } from './search/Search'
import { Tour } from './tour/Tour'
import { accentOf, usePreferences, usePreferenceState } from './preferences'
import { Rail, Shell, StatusChip, type RailEntry } from './shell'
import { useShortcut } from './shortcuts'
import type { Asked } from './sidebar/asked'
import { orderSidebar } from './sidebar/change'
import { useEntryMenu } from './sidebar/useEntryMenu'
import { useSidebar } from './sidebar/useSidebar'

const SidebarDialogs = laterOn(() =>
  import('./sidebar/SidebarDialogs').then((all) => all.SidebarDialogs),
)

/** One entry of the rail with its shortcut "g" and a letter. */
function Shortcut({ letter, open }: { letter: string; open: () => void }) {
  useShortcut(`g ${letter}`, open)
  return null
}

/** Jobs that go on without a browser. Only admins may ask. */
function TasksChip() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const tasks = useServer<{ tasks: Task[] }>('/tasks').data?.tasks ?? []
  const running = tasks.filter(({ endedAt }) => endedAt === null).length
  return (
    <StatusChip icon="clock" data-tour="tasks" onClick={() => void navigate({ to: '/activity' })}>
      {running > 0 ? t('status.tasks', { count: running }) : t('status.noTasks')}
    </StatusChip>
  )
}

/** Waits for the apps and alerts once, so that nothing jumps when they come. */
export function AppShell() {
  const lists = [useAppList(), useAlertList()]
  if (lists.some(({ isPending, failureCount }) => isPending && failureCount === 0)) return null
  return <Frame />
}

function Frame() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const path = useRouterState({ select: ({ location }) => location.pathname })
  const { background, accent, size, railNames } = usePreferences()
  const { isLocked } = usePreferenceState()
  const { loud } = useAlerts()
  const zone = useSession()?.zone ?? 'home'
  const { me, admin, as } = useViewer()
  useLive()
  const lost = useLost()
  useEffect(() => {
    rememberPlace(path)
  }, [path])
  const { entries } = useSidebar()
  const [asked, setAsked] = useState<Asked>()
  const menuOf = useEntryMenu(setAsked)
  const isAt = (id: string) => path === `/a/${id}` || path.startsWith(`/a/${id}/`)
  const places = entries.flatMap((entry): (RailEntry & { letter?: string })[] => {
    const inside = entry.kind === 'pin' ? [entry.app] : entry.apps
    const first = inside[0]
    if (!first) return []
    const current = inside.some(({ id }) => isAt(id))
    const common = {
      id: entry.id,
      movable: true,
      render: (
        <Link
          to="/a/$app"
          params={{ app: first.id }}
          {...(current && { 'aria-current': 'page' as const })}
        />
      ),
      open: () => void navigate({ to: '/a/$app', params: { app: first.id } }),
    }
    if (entry.kind === 'pin') {
      return [
        {
          ...common,
          label: first.name,
          icon: 'play',
          tile: <AppTile app={first} size="icon" />,
          menu: menuOf({ app: first, isNamedByApp: true }),
        },
      ]
    }
    const { id, icon, key, label, name } = entry
    const alone = inside.length === 1 ? first : undefined
    return [
      {
        ...common,
        label,
        icon,
        // With an icon that somebody has given the app itself.
        ...(alone?.icon && { tile: <AppTile app={alone} size="icon" /> }),
        ...(key && { keys: ['G', key.toUpperCase()], letter: key }),
        menu: menuOf({ group: id, app: alone, isNamedByApp: Boolean(alone) && !name }),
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
    <OfflineContext value={lost}>
      <Shortcut letter="h" open={home.open} />
      {places.map(
        ({ id, letter, open }) => letter && <Shortcut key={id} letter={letter} open={open} />,
      )}
      <Shell
        {...(lost && { trouble: `${t('problems.noServer')} ${t('problems.noServerText')}` })}
        background={background}
        size={size}
        accent={accentOf(accent).fill}
        names={railNames}
        rail={
          <Rail
            names={railNames}
            {...(!isLocked('railOrder') && { onOrder: orderSidebar })}
            home={<Link to="/" />}
            main={[home, ...places, ...(admin ? [add] : [])]}
            foot={[
              {
                id: 'search',
                label: t('search.title'),
                icon: 'search',
                keys: ['Ctrl', 'K'],
                render: <button type="button" data-tour="search" onClick={openSearch} />,
                open: openSearch,
              },
              {
                id: 'alerts',
                label: t('alerts.title'),
                icon: 'bell',
                count: loud.length,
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
            {admin && <TasksChip />}
            {/* Others can do nothing with either of them. */}
            {admin && (
              <>
                <StatusChip
                  icon={zone === 'internet' ? 'globe' : zone === 'vpn' ? 'shield' : 'home'}
                  onClick={() =>
                    void navigate({ to: '/settings/$page', params: { page: 'networks' } })
                  }
                >
                  {t(`activity.places.${zone}`)}
                </StatusChip>
                <StatusChip
                  onClick={() =>
                    void navigate({ to: '/settings/$page', params: { page: 'about' } })
                  }
                >
                  {version}
                </StatusChip>
              </>
            )}
          </>
        }
      >
        <Outlet />
      </Shell>
      {asked && (
        <Suspense>
          <SidebarDialogs
            asked={asked}
            onClose={() => {
              setAsked(undefined)
            }}
          />
        </Suspense>
      )}
      <Search />
      <Shortcuts />
      <Tour />
    </OfflineContext>
  )
}

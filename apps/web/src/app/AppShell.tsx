import { Link, Navigate, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Task } from '@let-there-be/shared'
import { stopViewingAs, useSession, useViewer } from './session'
import { useLive, useLost, useOutdated } from '../server/live'
import { useServer } from '../server/queries'
import { OfflineContext, SearchKeysContext } from '../ui'
import { useAlertList, useAlerts } from './alerts'
import { AppTile, useAppList, useApps } from './apps'
import { categories } from './categories'
import { version } from './version'
import { HelpMenu } from './help/HelpMenu'
import { PersonMenu } from './account/PersonMenu'
import { openShortcuts } from './help/open'
import { Shortcuts } from './help/Shortcuts'
import { goTo, shownKeys, useKeys } from './keys'
import { laterOn } from './later'
import { forgetPlaces, rememberPlace, startPath, useLastPlaces } from './places'
import { openSearch } from './search/open'
import { Search } from './search/Search'
import { Tour } from './tour/Tour'
import { accentOf, usePreferences, usePreferenceState } from './preferences'
import { forgetHelper, toggleHelper, useHelperPanel } from './helper/open'
import { Rail, Shell, StatusChip, type RailEntry } from './shell'
import { useShortcut } from './shortcuts'
import type { Asked } from './sidebar/asked'
import { orderSidebar, unfoldGroup } from './sidebar/change'
import { useEntryMenu } from './sidebar/useEntryMenu'
import { useSidebar } from './sidebar/useSidebar'
import { openTasks, useTasksState } from './tasks/open'

const SidebarDialogs = laterOn(() =>
  import('./sidebar/SidebarDialogs').then((all) => all.SidebarDialogs),
)

const TasksSheet = laterOn(() => import('./tasks/TasksSheet').then((all) => all.TasksSheet))

const HelperPanel = laterOn(() => import('./helper/HelperPanel').then((all) => all.HelperPanel))

/** Keys that somebody can change. */
function Shortcut({ keys, run }: { keys: string | undefined; run: () => void }) {
  useShortcut(keys, run)
  return null
}

/** To the field that searches this page, or the dialog above it. */
function searchHere() {
  Array.from(document.querySelectorAll<HTMLElement>('[data-page-search]'))
    .findLast((field) => !field.closest('[inert], [aria-hidden="true"]'))
    ?.focus()
}

/** Jobs that go on without a browser. Only admins may ask. */
function TasksChip() {
  const { t } = useTranslation()
  const tasks = useServer<{ tasks: Task[] }>('/tasks').data?.tasks ?? []
  const running = tasks.filter(({ endedAt }) => endedAt === null).length
  const isUsed = useTasksState() !== undefined
  return (
    <>
      <StatusChip
        icon="clock"
        data-tour="tasks"
        onClick={() => {
          openTasks()
        }}
      >
        {running > 0 ? t('status.tasks', { count: running }) : t('status.noTasks')}
      </StatusChip>
      {isUsed && (
        <Suspense>
          <TasksSheet />
        </Suspense>
      )}
    </>
  )
}

/** Waits for the apps and alerts once, so that nothing jumps when they come. */
export function AppShell() {
  const lists = [useAppList(), useAlertList()]
  if (lists.some(({ isPending, failureCount }) => isPending && failureCount === 0)) return null
  return <Begin />
}

/** Whoever opens the app without an address begins where they want to. */
function Begin() {
  const { start } = usePreferences()
  const { me } = useViewer()
  const { apps } = useApps()
  const isNew = useLastPlaces().length === 0
  const path = useRouterState({ select: ({ location }) => location.pathname })
  const goal = startPath(start, apps)
  // The tour begins at Home.
  if (isNew && me.toured && path === '/' && goal !== '/') return <Navigate to={goal} replace />
  return <Frame />
}

function Frame() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const path = useRouterState({ select: ({ location }) => location.pathname })
  const { background, accent, size, railNames, railOpen } = usePreferences()
  const { isLocked } = usePreferenceState()
  const { loud } = useAlerts()
  const zone = useSession()?.zone ?? 'home'
  const { me, admin, as } = useViewer()
  useLive()
  const lost = useLost()
  const outdated = useOutdated()
  useEffect(() => {
    rememberPlace(path)
  }, [path])
  useEffect(
    () => () => {
      forgetPlaces()
      forgetHelper()
    },
    [],
  )
  const { helper } = me
  const isHelping = useHelperPanel()?.open === true && helper !== null
  const { keyOf, keyFor } = useKeys()
  const { entries } = useSidebar()
  const [asked, setAsked] = useState<Asked>()
  const menuOf = useEntryMenu(setAsked)
  const isAt = (id: string) => path === `/a/${id}` || path.startsWith(`/a/${id}/`)
  const places = entries.flatMap((entry): (RailEntry & { shortcut: string | undefined })[] => {
    if (entry.kind === 'page') {
      const { id, page } = entry
      const shortcut = keyOf(goTo(id))
      return [
        {
          ...{ id, shortcut, label: page.title, icon: page.icon, movable: true },
          keys: shownKeys(shortcut),
          render: <Link to={page.to} activeOptions={{ exact: true }} />,
          open: () => void navigate({ to: page.to }),
          menu: menuOf({ page, isNamedByApp: false }),
        },
      ]
    }
    const inside = entry.kind === 'pin' ? [entry.app] : entry.apps
    const first = inside[0]
    if (!first) return []
    const current = inside.some(({ id }) => isAt(id))
    const letter = entry.kind === 'group' ? entry.key : undefined
    const shortcut = keyOf(goTo(entry.id), letter && `g ${letter}`)
    const common = {
      id: entry.id,
      movable: true,
      shortcut,
      keys: shownKeys(shortcut),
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
          icon: categories[first.category].icon,
          tile: <AppTile app={first} size="icon" />,
          menu: menuOf({ app: first, isNamedByApp: true }),
        },
      ]
    }
    const { id, icon, label, name } = entry
    const alone = inside.length === 1 ? first : undefined
    return [
      {
        ...common,
        label,
        icon,
        // With an icon that somebody has given the app itself.
        ...(alone?.icon && { tile: <AppTile app={alone} size="icon" /> }),
        menu: menuOf({ group: id, app: alone, isNamedByApp: Boolean(alone) && !name }),
        ...(inside.length > 1 && {
          inside: inside.map((app) => ({
            id: `${id} ${app.id}`,
            label: app.name,
            icon: categories[app.category].icon,
            tile: <AppTile app={app} size="icon" />,
            render: <Link to="/a/$app" params={{ app: app.id }} />,
            open: () => void navigate({ to: '/a/$app', params: { app: app.id } }),
          })),
          isOpen: railOpen.includes(id),
          ...(!isLocked('railOpen') && {
            onUnfold: (open: boolean) => {
              unfoldGroup(id, open)
            },
          }),
        }),
      },
    ]
  })

  const home: RailEntry = {
    id: 'home',
    label: t('home.title'),
    icon: 'home',
    keys: shownKeys(keyFor('home')),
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
  const openSettings = () => void navigate({ to: '/settings' })

  return (
    <OfflineContext value={lost}>
      <SearchKeysContext value={shownKeys(keyFor('pageSearch')) ?? []}>
        <Shortcut keys={keyFor('home')} run={home.open} />
        <Shortcut keys={keyFor('settings')} run={openSettings} />
        <Shortcut keys={keyFor('pageSearch')} run={searchHere} />
        {helper && <Shortcut keys={keyFor('helper')} run={toggleHelper} />}
        {places.map(({ id, shortcut, open }) => (
          <Shortcut key={id} keys={shortcut} run={open} />
        ))}
        <Shell
          {...(lost && { trouble: `${t('problems.noServer')} ${t('problems.noServerText')}` })}
          background={background}
          size={size}
          accent={accentOf(accent).fill}
          names={railNames}
          side={
            isHelping && (
              <Suspense>
                <HelperPanel helper={helper} />
              </Suspense>
            )
          }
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
                  keys: shownKeys(keyFor('search')),
                  render: <button type="button" data-tour="search" onClick={openSearch} />,
                  open: openSearch,
                },
                // Without a model there is no trace of it (docs/HELPER.md).
                ...(helper
                  ? [
                      {
                        id: 'helper',
                        label: t('help.keys.helper'),
                        icon: 'robot' as const,
                        keys: shownKeys(keyFor('helper')),
                        render: (
                          <button
                            type="button"
                            data-helper=""
                            aria-expanded={isHelping}
                            onClick={toggleHelper}
                          />
                        ),
                        open: toggleHelper,
                      },
                    ]
                  : []),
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
                  keys: shownKeys(keyFor('settings')),
                  render: <Link to="/settings" />,
                  open: openSettings,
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
              {outdated && (
                <StatusChip
                  icon="reload"
                  onClick={() => {
                    window.location.reload()
                  }}
                >
                  {t('status.outdated')}
                </StatusChip>
              )}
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
      </SearchKeysContext>
    </OfflineContext>
  )
}

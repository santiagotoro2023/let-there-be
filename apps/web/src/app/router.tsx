import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Navigate,
  Outlet,
  useRouterState,
  type RouteComponent,
} from '@tanstack/react-router'
import { useEffect } from 'react'
import { CrashPage, NoServerPage, NotFoundPage } from '../pages/errors/ErrorPages'
import { HomePage } from '../pages/home/HomePage'
import { AppShell } from './AppShell'
import { forAdmins } from './forAdmins'
import { detour } from './gate'
import { hasLeft, useSession } from './session'
import { useSetup } from '../sample/setup'

const waiting: (() => Promise<unknown>)[] = []
/** A page that comes in its own file. */
const lazily: typeof lazyRouteComponent = (load, name) => {
  waiting.push(load)
  return lazyRouteComponent(load, name)
}

/** Loads all pages one by one once the first one stands, so that no change of page waits for a file. */
export function loadPages(): void {
  const next = () => {
    const load = waiting.shift()
    // Without a network the page itself says so when somebody opens it.
    if (load) void load().then(later, later)
  }
  const later = () => {
    window.setTimeout(next, 50)
  }
  window.setTimeout(next, 1000)
}

/** Whoever is not signed in sees the sign-in, whatever the address says. */
function Gate() {
  const session = useSession()
  const { invitation } = useSetup()
  // What the outlet shows, not what the address says: that is ahead for as long as a page loads.
  const path = useRouterState({ select: ({ matches }) => matches.at(-1)?.pathname ?? '/' })
  const goal = session && detour(session, path, invitation !== undefined)
  useEffect(() => {
    // After signing in, on to where they wanted to go.
    if (goal === '/sign-in') wanted.path = hasLeft() ? '/' : window.location.pathname
  }, [goal, path])
  if (path.startsWith('/dev/')) return <Outlet />
  if (!session) return <NoServerPage />
  if (goal === '/') return <Navigate to={wanted.path} replace />
  return goal ? <Navigate to={goal} replace /> : <Outlet />
}
const wanted = { path: '/' }

const root = createRootRoute({ component: Gate })

const app = createRoute({
  getParentRoute: () => root,
  id: 'app',
  component: AppShell,
})
const page = <Path extends string>(path: Path, component: RouteComponent) =>
  createRoute({ getParentRoute: () => app, path, component })

const validateSearch = ({ view }: Record<string, unknown>): { view?: string } =>
  typeof view === 'string' ? { view } : {}

/** Shows a part of a list or opens one entry: `?view=inbox`. */
const pageWithView = <Path extends string>(path: Path, component: RouteComponent) =>
  createRoute({ getParentRoute: () => app, path, component, validateSearch })

const pages = [
  page('/', HomePage),
  pageWithView(
    '/a/$app',
    lazily(() => import('../pages/apps/AppPage'), 'AppPage'),
  ),
  pageWithView(
    '/a/$app/document/$document',
    lazily(() => import('../services/paperless/DocumentPage'), 'DocumentPage'),
  ),
  page(
    '/a/$app/chat/$chat',
    lazily(() => import('../services/chat/ChatPage'), 'ChatPage'),
  ),
  page(
    '/a/$app/change',
    forAdmins(lazily(() => import('../services/nginx/ChangePage'), 'ChangePage')),
  ),
  page(
    '/a/$app/settings',
    forAdmins(lazily(() => import('../pages/apps/AppSettingsPage'), 'AppSettingsPage')),
  ),
  page('/a/$app/vm/$vm', forAdmins(lazily(() => import('../services/proxmox/VmPage'), 'VmPage'))),
  page(
    '/a/$app/site/$site',
    forAdmins(lazily(() => import('../services/nginx/SitePage'), 'SitePage')),
  ),
  page('/lab/hosts', forAdmins(lazily(() => import('../pages/lab/HostsPage'), 'HostsPage'))),
  page('/lab/map', forAdmins(lazily(() => import('../pages/lab/MapPage'), 'MapPage'))),
  page(
    '/apps',
    lazily(() => import('../pages/apps/Catalogue'), 'ConnectedPage'),
  ),
  page('/add', forAdmins(lazily(() => import('../pages/apps/Catalogue'), 'AddAppPage'))),
  page('/add/$id', forAdmins(lazily(() => import('../pages/apps/CataloguePage'), 'CataloguePage'))),
  page(
    '/add/$id/progress',
    forAdmins(lazily(() => import('../pages/apps/ProgressPage'), 'ProgressPage')),
  ),
  page(
    '/alerts',
    lazily(() => import('../pages/alerts/AlertsPage'), 'AlertsPage'),
  ),
  createRoute({
    getParentRoute: () => app,
    path: '/activity',
    component: lazily(() => import('../pages/activity/ActivityPage'), 'ActivityPage'),
    validateSearch: ({
      view,
      person,
    }: Record<string, unknown>): Partial<Record<'view' | 'person', string>> => ({
      ...(typeof view === 'string' && { view }),
      ...(typeof person === 'string' && { person }),
    }),
  }),
  page(
    '/settings',
    lazily(() => import('../pages/settings/SettingsFrame'), 'SettingsStart'),
  ),
  page(
    '/settings/$page',
    lazily(() => import('../pages/settings/SettingsFrame'), 'SettingsFrame'),
  ),
  page(
    '/settings/users/$user',
    lazily(() => import('../pages/settings/SettingsFrame'), 'UserFrame'),
  ),
  // Everything else, inside the frame: whoever is lost still has the rail.
  page('$', NotFoundPage),
] as const

// Without the rail: nobody is signed in yet, or nothing is there yet.
const signIn = createRoute({
  getParentRoute: () => root,
  path: '/sign-in',
  component: lazily(() => import('../pages/setup/SignInPage'), 'SignInPage'),
})
const back = createRoute({
  getParentRoute: () => root,
  path: '/sign-in/back',
  component: lazily(() => import('../pages/setup/ArrivalPages'), 'BackPage'),
})
const invitation = createRoute({
  getParentRoute: () => root,
  path: '/invitation',
  component: lazily(() => import('../pages/setup/ArrivalPages'), 'InvitationPage'),
})
const setup = createRoute({
  getParentRoute: () => root,
  path: '/setup/$step',
  component: lazily(() => import('../pages/setup/SetupPage'), 'SetupPage'),
})

// Only for building the app. A production build does not contain them.
const gallery = createRoute({
  getParentRoute: () => root,
  path: '/dev/gallery',
  component: lazyRouteComponent(() => import('../dev/Gallery'), 'Gallery'),
})
const firstTwin = createRoute({
  getParentRoute: () => root,
  path: '/dev/twins',
  component: lazyRouteComponent(() => import('../dev/Twins'), 'Twins'),
})

const twins = createRoute({
  getParentRoute: () => root,
  path: '/dev/twins/$number',
  component: lazyRouteComponent(() => import('../dev/Twins'), 'Twins'),
})

export const router = createRouter({
  routeTree: root.addChildren([
    app.addChildren(pages),
    signIn,
    back,
    invitation,
    setup,
    ...(import.meta.env.DEV || import.meta.env.MODE === 'e2e' ? [gallery, firstTwin, twins] : []),
  ]),
  scrollRestoration: true,
  defaultErrorComponent: CrashPage,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

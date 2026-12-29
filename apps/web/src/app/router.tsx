import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  type RouteComponent,
} from '@tanstack/react-router'
import { CrashPage, NotFoundPage } from '../pages/errors/ErrorPages'
import { HomePage } from '../pages/home/HomePage'
import { AppShell } from './AppShell'
import { forAdmins } from './forAdmins'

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

const root = createRootRoute({ component: Outlet })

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
  pageWithView(
    '/activity',
    lazily(() => import('../pages/activity/ActivityPage'), 'ActivityPage'),
  ),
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

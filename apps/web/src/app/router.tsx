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
import { soon, withTexts } from './later'
import { hasLeft, useSession } from './session'
import { isUnfinished, setupSteps, useSetup } from '../pages/setup/state'

/** A page that comes in its own file. */
const lazily: typeof lazyRouteComponent = (load, name) => {
  const whole = withTexts(load)
  soon(whole)
  return lazyRouteComponent(whole, name)
}

/** Whoever is not signed in sees the sign-in, whatever the address says. */
function Gate() {
  const session = useSession()
  const setup = useSetup()
  const { invitation, reached } = setup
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
  // Into the wizard at the step where they left it.
  const isInWizard = session.state === 'setup' ? goal : path === '/' && isUnfinished(setup, session)
  const step = isInWizard ? setupSteps[reached] : undefined
  if (step) return <Navigate to="/setup/$step" params={{ step }} replace />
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

const pages = [
  page('/', HomePage),
  page(
    '/a/$app',
    lazily(() => import('../pages/apps/AppPage'), 'AppPage'),
  ),
  // The pages of an app itself. Which there are is its own business (services/registry.ts).
  page(
    '/a/$app/$',
    lazily(() => import('../pages/apps/AppPage'), 'AppPage'),
  ),
  page(
    '/a/$app/settings',
    forAdmins(lazily(() => import('../pages/apps/AppSettingsPage'), 'AppSettingsPage')),
  ),
  page(
    '/apps',
    lazily(() => import('../pages/apps/Catalogue'), 'ConnectedPage'),
  ),
  page('/add', forAdmins(lazily(() => import('../pages/apps/Catalogue'), 'AddAppPage'))),
  page('/add/$id', forAdmins(lazily(() => import('../pages/apps/CataloguePage'), 'CataloguePage'))),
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

// The frame of the wizard, for whoever is in already.
const hostGuide = createRoute({
  getParentRoute: () => root,
  path: '/guide/proxmox/$step',
  component: forAdmins(lazily(() => import('../pages/hosts/HostGuide'), 'HostGuide')),
})
const vpnGuide = createRoute({
  getParentRoute: () => root,
  path: '/guide/wireguard/$step',
  component: forAdmins(lazily(() => import('../pages/hosts/VpnGuide'), 'VpnGuide')),
  // Whoever comes from an app that is there already.
  validateSearch: ({ app }: Record<string, unknown>): { app?: string } =>
    typeof app === 'string' ? { app } : {},
})
const ollamaGuide = createRoute({
  getParentRoute: () => root,
  path: '/guide/ollama/$step',
  component: forAdmins(lazily(() => import('../pages/hosts/OllamaGuide'), 'OllamaGuide')),
})

const nginxGuide = createRoute({
  getParentRoute: () => root,
  path: '/guide/nginx/$step',
  component: forAdmins(lazily(() => import('../pages/hosts/NginxGuide'), 'NginxGuide')),
})

// Only for building the app. A production build does not contain them.
const gallery = createRoute({
  getParentRoute: () => root,
  path: '/dev/gallery',
  component: lazyRouteComponent(
    withTexts(() => import('../dev/Gallery')),
    'Gallery',
  ),
})
const firstTwin = createRoute({
  getParentRoute: () => root,
  path: '/dev/twins',
  component: lazyRouteComponent(
    withTexts(() => import('../dev/Twins')),
    'Twins',
  ),
})

const twins = createRoute({
  getParentRoute: () => root,
  path: '/dev/twins/$number',
  component: lazyRouteComponent(
    withTexts(() => import('../dev/Twins')),
    'Twins',
  ),
})

export const router = createRouter({
  routeTree: root.addChildren([
    app.addChildren(pages),
    signIn,
    back,
    invitation,
    setup,
    hostGuide,
    vpnGuide,
    ollamaGuide,
    nginxGuide,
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

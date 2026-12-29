import type { ReactNode } from 'react'
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
} from '@tanstack/react-router'
import { ActivityPage } from '../pages/activity/ActivityPage'
import { AlertsPage } from '../pages/alerts/AlertsPage'
import { AppPage } from '../pages/apps/AppPage'
import { AppSettingsPage } from '../pages/apps/AppSettingsPage'
import { AddAppPage, ConnectedPage } from '../pages/apps/Catalogue'
import { CataloguePage } from '../pages/apps/CataloguePage'
import { ProgressPage } from '../pages/apps/ProgressPage'
import { CrashPage, NotFoundPage } from '../pages/errors/ErrorPages'
import { HostsPage } from '../pages/lab/HostsPage'
import { MapPage } from '../pages/lab/MapPage'
import { ChatPage } from '../services/chat/ChatPage'
import { ChangePage } from '../services/nginx/ChangePage'
import { SitePage } from '../services/nginx/SitePage'
import { DocumentPage } from '../services/paperless/DocumentPage'
import { VmPage } from '../services/proxmox/VmPage'
import { HomePage } from '../pages/home/HomePage'
import { SettingsFrame, SettingsStart, UserFrame } from '../pages/settings/SettingsFrame'
import { SetupPage } from '../pages/setup/SetupPage'
import { SignInPage } from '../pages/setup/SignInPage'
import { AppShell } from './AppShell'
import { forAdmins } from './forAdmins'

const root = createRootRoute({ component: Outlet })

const app = createRoute({
  getParentRoute: () => root,
  id: 'app',
  component: AppShell,
})
const page = <Path extends string>(path: Path, component: () => ReactNode) =>
  createRoute({ getParentRoute: () => app, path, component })

const validateSearch = ({ view }: Record<string, unknown>): { view?: string } =>
  typeof view === 'string' ? { view } : {}

/** Shows a part of a list or opens one entry: `?view=inbox`. */
const pageWithView = <Path extends string>(path: Path, component: () => ReactNode) =>
  createRoute({ getParentRoute: () => app, path, component, validateSearch })

const pages = [
  page('/', HomePage),
  pageWithView('/a/$app', AppPage),
  pageWithView('/a/$app/document/$document', DocumentPage),
  page('/a/$app/chat/$chat', ChatPage),
  page('/a/$app/change', forAdmins(ChangePage)),
  page('/a/$app/settings', forAdmins(AppSettingsPage)),
  page('/a/$app/vm/$vm', forAdmins(VmPage)),
  page('/a/$app/site/$site', forAdmins(SitePage)),
  page('/lab/hosts', forAdmins(HostsPage)),
  page('/lab/map', forAdmins(MapPage)),
  page('/apps', ConnectedPage),
  page('/add', forAdmins(AddAppPage)),
  page('/add/$id', forAdmins(CataloguePage)),
  page('/add/$id/progress', forAdmins(ProgressPage)),
  page('/alerts', AlertsPage),
  pageWithView('/activity', ActivityPage),
  page('/settings', SettingsStart),
  page('/settings/$page', SettingsFrame),
  page('/settings/users/$user', UserFrame),
  // Everything else, inside the frame: whoever is lost still has the rail.
  page('$', NotFoundPage),
] as const

// Without the rail: nobody is signed in yet, or nothing is there yet.
const signIn = createRoute({
  getParentRoute: () => root,
  path: '/sign-in',
  component: SignInPage,
})
const setup = createRoute({
  getParentRoute: () => root,
  path: '/setup/$step',
  component: SetupPage,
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

import type { ReactNode } from 'react'
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
} from '@tanstack/react-router'
import { AppPage } from '../pages/apps/AppPage'
import { AppSettingsPage } from '../pages/apps/AppSettingsPage'
import { AddAppPage, ConnectedPage } from '../pages/apps/Catalogue'
import { CataloguePage } from '../pages/apps/CataloguePage'
import { ProgressPage } from '../pages/apps/ProgressPage'
import { CrashPage, NotFoundPage } from '../pages/errors/ErrorPages'
import { HostsPage } from '../pages/lab/HostsPage'
import { MapPage } from '../pages/lab/MapPage'
import { VmPage } from '../services/proxmox/VmPage'
import { HomePage } from '../pages/home/HomePage'
import { SettingsFrame, SettingsStart, UserFrame } from '../pages/settings/SettingsFrame'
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

const pages = [
  page('/', HomePage),
  page('/a/$app', AppPage),
  page('/a/$app/settings', forAdmins(AppSettingsPage)),
  page('/a/$app/vm/$vm', forAdmins(VmPage)),
  page('/a/$app/site/$site', NotFoundPage),
  page('/lab/hosts', forAdmins(HostsPage)),
  page('/lab/map', forAdmins(MapPage)),
  page('/apps', ConnectedPage),
  page('/add', forAdmins(AddAppPage)),
  page('/add/$id', forAdmins(CataloguePage)),
  page('/add/$id/progress', forAdmins(ProgressPage)),
  page('/alerts', NotFoundPage),
  page('/activity', NotFoundPage),
  page('/settings', SettingsStart),
  page('/settings/$page', SettingsFrame),
  page('/settings/users/$user', UserFrame),
  page('/setup/$step', NotFoundPage),
  // Everything else, inside the frame: whoever is lost still has the rail.
  page('$', NotFoundPage),
] as const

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

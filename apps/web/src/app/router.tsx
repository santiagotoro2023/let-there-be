import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
} from '@tanstack/react-router'
import { HomePage } from '../pages/home/HomePage'
import { AppShell } from './AppShell'

const root = createRootRoute({ component: Outlet })

const app = createRoute({ getParentRoute: () => root, id: 'app', component: AppShell })
const home = createRoute({ getParentRoute: () => app, path: '/', component: HomePage })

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
    app.addChildren([home]),
    ...(import.meta.env.DEV ? [gallery, firstTwin, twins] : []),
  ]),
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

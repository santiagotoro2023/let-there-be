import type { RouteComponent } from '@tanstack/react-router'
import { NotFoundPage } from '../pages/errors/ErrorPages'
import { useViewer } from '../sample/people'

/** Everybody else gets the answer for a page that does not exist. */
export function forAdmins(Page: RouteComponent): RouteComponent {
  const ForAdmins: RouteComponent = () => (useViewer().admin ? <Page /> : <NotFoundPage />)
  // The router loads the page before it leaves the old one.
  if (Page.preload) ForAdmins.preload = Page.preload
  return ForAdmins
}

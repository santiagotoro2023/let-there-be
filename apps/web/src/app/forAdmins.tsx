import type { ComponentType, ReactNode } from 'react'
import { NotFoundPage } from '../pages/errors/ErrorPages'
import { useViewer } from '../sample/people'

/** Everybody else gets the answer for a page that does not exist. */
export function forAdmins(Page: ComponentType): () => ReactNode {
  return function ForAdmins() {
    return useViewer().admin ? <Page /> : <NotFoundPage />
  }
}

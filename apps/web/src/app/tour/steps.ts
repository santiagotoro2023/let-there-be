import type { BuiltInRole } from '@let-there-be/shared'

export interface TourStep {
  /** Also the key of its text. */
  id: 'sidebar' | 'add' | 'search' | 'customise' | 'tasks' | 'alerts'
  /** The page it needs. Without one, the target is on every page. */
  page?: string
  /** Who has this button. */
  roles: readonly BuiltInRole[]
}

const everybody = ['owner', 'admin', 'member', 'guest'] as const
const admins = ['owner', 'admin'] as const

/** docs/FIRST-RUN.md section 2. The target carries the id as `data-tour`. */
export const tourSteps: readonly TourStep[] = [
  { id: 'sidebar', roles: everybody },
  { id: 'add', roles: admins },
  { id: 'search', roles: everybody },
  { id: 'customise', page: '/', roles: ['owner', 'admin', 'member'] },
  { id: 'tasks', roles: admins },
  { id: 'alerts', roles: everybody },
]

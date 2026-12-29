import type { Core } from './core.ts'
import type { Viewer } from './sessions.ts'

/** Who may know that something changed. Asked anew for each person, at the moment it is sent. */
export type Audience = (viewer: Viewer) => boolean
type Listener = (paths: readonly string[], audience: Audience) => void

const listeners = new WeakMap<Core, Set<Listener>>()

/** Tells every open page of those people that these answers of the API are out of date. */
export function publish(core: Core, paths: readonly string[], audience: Audience): void {
  for (const listener of listeners.get(core) ?? []) listener(paths, audience)
}

export function listen(core: Core, listener: Listener): () => void {
  const all = listeners.get(core) ?? new Set()
  listeners.set(core, all.add(listener))
  return () => {
    all.delete(listener)
  }
}

/** Whether any page is open. Without one the server asks the services less often. */
export const isWatched = (core: Core): boolean => (listeners.get(core)?.size ?? 0) > 0

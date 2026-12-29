import type { Core } from './core.ts'
import type { Viewer } from './sessions.ts'

/** Who may know that something changed. Asked anew for each person, at the moment it is sent. */
export type Audience = (viewer: Viewer) => boolean
type Listener = (paths: readonly string[], audience: Audience) => void

const listeners = new WeakMap<Core, Set<Listener>>()

interface News {
  at: number
  paths: readonly string[]
  audience: Audience
}
const recent = new WeakMap<Core, News[]>()
/** Longer than a page takes from its first question until it listens. */
const recentMs = 30_000
const mostRecent = 500

/** Tells every open page of those people that these answers of the API are out of date. */
export function publish(core: Core, paths: readonly string[], audience: Audience): void {
  recent.set(core, [
    ...recentNews(core).slice(1 - mostRecent),
    { at: core.now().getTime(), paths, audience },
  ])
  for (const listener of listeners.get(core) ?? []) listener(paths, audience)
}

/**
 * What has just changed. A page asks for its data first and listens a moment later: without this,
 * it would never hear of what happened in between.
 */
export const recentNews = (core: Core): readonly News[] => {
  const since = core.now().getTime() - recentMs
  return (recent.get(core) ?? []).filter(({ at }) => at >= since)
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

import { randomBytes } from 'node:crypto'
import { Problem } from '../problem.ts'
import type { Core } from './core.ts'
import type { Viewer } from './sessions.ts'

/** Long enough to click, too short to keep. */
const lifeMs = 2 * 60_000

/** What exactly was confirmed. */
export interface Deed {
  action: string
  object: string
}
interface Given extends Deed {
  sessionId: string
  until: number
}

// Only in memory: after a restart somebody clicks once more.
const given = new WeakMap<Core, Map<string, Given>>()
const tokensOf = (core: Core): Map<string, Given> => {
  const known = given.get(core)
  if (known) return known
  const fresh = new Map<string, Given>()
  given.set(core, fresh)
  return fresh
}

export function giveToken(core: Core, { session }: Viewer, { action, object }: Deed): string {
  const tokens = tokensOf(core)
  const now = core.now().getTime()
  for (const [token, { until, sessionId }] of tokens) {
    // One at a time. Whoever opens a second dialog has left the first.
    if (until < now || sessionId === session.id) tokens.delete(token)
  }
  const token = randomBytes(32).toString('base64url')
  tokens.set(token, { action, object, sessionId: session.id, until: now + lifeMs })
  return token
}

/** Uses it up, also when it was for something else. */
export function useToken(core: Core, viewer: Viewer, token: unknown, deed: Deed): void {
  const tokens = tokensOf(core)
  const found = typeof token === 'string' ? tokens.get(token) : undefined
  if (typeof token === 'string') tokens.delete(token)
  const right =
    found &&
    found.until >= core.now().getTime() &&
    found.sessionId === viewer.session.id &&
    found.action === deed.action &&
    found.object === deed.object
  if (!right) throw new Problem('forbidden', { detail: 'unconfirmed' })
}

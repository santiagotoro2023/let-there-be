import type { SessionState } from '@let-there-be/shared'

/** The steps somebody can be at before they are in. */
const before = {
  setup: ['/setup/language', '/setup/account'],
  signed_out: ['/sign-in'],
  code: ['/sign-in'],
  factor: ['/setup/factor', '/setup/account', '/setup/language'],
} as const

/** Steps that somebody with an invitation takes before they have an account. */
const invited = ['/setup/language', '/setup/account']

/**
 * Where somebody has to go instead, if anywhere. The server refuses everything else anyway, this
 * only spares them the empty page.
 */
export function detour(
  { state }: Pick<SessionState, 'state'>,
  path: string,
  hasInvitation: boolean,
): string | undefined {
  // The way in for people with an invitation, and the way back from a sign-in provider.
  if (path === '/invitation' || path === '/sign-in/back' || path.startsWith('/dev/')) return
  if (state === 'signed_in') return path === '/sign-in' ? '/' : undefined
  if (state === 'signed_out' && hasInvitation && invited.includes(path)) return
  const allowed: readonly string[] = before[state]
  return allowed.includes(path) ? undefined : allowed[0]
}

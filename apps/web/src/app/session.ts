import type { BuiltInRole, Me, SessionState } from '@let-there-be/shared'
import { borrowEyes, call, onApi } from '../server/api'
import { createStore } from './store'

/** Undefined while the server cannot be reached. */
const session = createStore<SessionState | undefined>(undefined)
export const useSession = session.use
export const getSession = session.get
export const onSession = session.listen
/** What the server said after signing in, a code, or a second factor. */
export const takeSession = (next: SessionState): void => {
  left = false
  session.set(next)
}

export const loadSession = async (): Promise<void> => {
  session.set(await call<SessionState>('GET', '/session'))
}

/** Whose eyes are borrowed. Only for the name in the status bar: the server decides the rest. */
const borrowed = createStore<{ name: string } | undefined>(undefined)

export async function viewAs(kind: 'role' | 'person', id: string, name: string): Promise<void> {
  borrowEyes(`${kind}:${id}`)
  try {
    await loadSession()
    borrowed.set({ name })
  } catch (error) {
    borrowEyes(undefined)
    throw error
  }
}

export async function stopViewingAs(): Promise<void> {
  borrowEyes(undefined)
  borrowed.set(undefined)
  await loadSession()
}

/** They left by themselves. Whoever comes next begins at Home, not at the page of the last one. */
let left = false
export const hasLeft = (): boolean => left

export async function signOut(): Promise<void> {
  borrowEyes(undefined)
  borrowed.set(undefined)
  const next = await call<SessionState>('DELETE', '/session')
  left = true
  session.set(next)
}

onApi({
  signedOut: () => {
    borrowEyes(undefined)
    borrowed.set(undefined)
    void loadSession()
  },
})

export interface Viewer {
  me: Me
  role: BuiltInRole
  admin: boolean
  as: { name: string } | undefined
}

/** Who is looking. Only below the gate, where somebody is signed in. */
export function useViewer(): Viewer {
  const now = useSession()
  const as = borrowed.use()
  if (now?.state !== 'signed_in') throw new Error('This page needs somebody who is signed in.')
  const { me } = now
  const { base } = me.role
  return { me, role: base, admin: base === 'owner' || base === 'admin', as }
}

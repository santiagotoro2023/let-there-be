import type { SessionState } from '@let-there-be/shared'
import { getSession } from '../../app/session'
import { createStore } from '../../app/store'
import { call } from '../../server/api'

/** The steps of docs/FIRST-RUN.md section 1, as they stand in the address. The next ones follow with their phase. */
export const setupSteps = ['language', 'account', 'factor', 'look', 'host'] as const
export type SetupStep = (typeof setupSteps)[number]
/** Whoever is invited finds everything set up. */
export const stepsFor = (mode: Setup['mode']): readonly SetupStep[] =>
  mode === 'first' ? setupSteps : setupSteps.slice(0, 4)

export interface Invitation {
  token: string
  name: string
  /** They had an account already and lost the way in. */
  back: boolean
}

export interface Setup {
  /** `later`: somebody who has been here before. */
  mode: 'first' | 'invited' | 'later'
  /** How far somebody has come. */
  reached: number
  /** Who, as soon as there is an account. */
  who?: string | undefined
  /** The link somebody came with. Works once. */
  invitation?: Invitation | undefined
}

const fresh: Setup = { mode: 'later', reached: 0 }

const key = 'let-there-be.setup'
const read = (from: Storage): Setup | undefined => {
  const stored = from.getItem(key)
  return stored ? (JSON.parse(stored) as Setup) : undefined
}
// A reloaded page goes on where it was.
const setup = createStore<Setup>(read(sessionStorage) ?? fresh)
export const useSetup = setup.use
export const getSetup = setup.get

const idOf = (session: SessionState | undefined): string | undefined =>
  session && 'me' in session ? session.me.id : undefined

export const changeSetup = (change: Partial<Setup>): void => {
  setup.set((now) => ({ ...now, who: idOf(getSession()), ...change }))
  const { mode, reached, who, invitation } = setup.get()
  sessionStorage.setItem(key, JSON.stringify(setup.get()))
  // For a browser that is closed and opened again. The link of an invitation is not kept: until
  // it is used, it is as good as a password.
  if (mode === 'later') localStorage.removeItem(key)
  else if (who && !invitation) localStorage.setItem(key, JSON.stringify({ mode, reached, who }))
}

export const beginSetup = (start: Partial<Setup>): void => {
  setup.set(fresh)
  changeSetup(start)
}

/** Whether this person still has a step of the wizard before them. */
export const isUnfinished = ({ mode, who }: Setup, session: SessionState | undefined): boolean =>
  mode !== 'later' && session?.state === 'signed_in' && who === session.me.id

/** Puts somebody back where they closed the browser. */
export const resumeSetup = async (session: SessionState | undefined): Promise<void> => {
  const { mode } = setup.get()
  if (session?.state === 'setup' && mode !== 'first') {
    // Whoever has entered the code goes on after it.
    const { codeEntered } = await call<{ codeEntered: boolean }>('GET', '/setup').catch(() => ({
      codeEntered: false,
    }))
    beginSetup({ mode: 'first', reached: codeEntered ? 1 : 0 })
    return
  }
  if (mode !== 'later') return
  const kept = read(localStorage)
  if (kept?.who && kept.who === idOf(session)) beginSetup(kept)
  else if (session?.state === 'factor' && session.me.role.base === 'owner') {
    beginSetup({ mode: 'first', reached: 2 })
  }
}

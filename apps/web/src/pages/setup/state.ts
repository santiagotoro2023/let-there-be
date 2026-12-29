import type { SessionState } from '@let-there-be/shared'
import { createStore } from '../../app/store'

/** The steps of docs/FIRST-RUN.md section 1, as they stand in the address. The next ones follow with their phase. */
export const setupSteps = ['language', 'account', 'factor', 'look'] as const
export type SetupStep = (typeof setupSteps)[number]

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
  /** The link somebody came with. Works once. */
  invitation?: Invitation | undefined
}

const fresh: Setup = { mode: 'later', reached: 0 }

// A reloaded page goes on where it was.
const key = 'let-there-be.setup'
const stored = sessionStorage.getItem(key)
const setup = createStore<Setup>(stored ? (JSON.parse(stored) as Setup) : fresh)
export const useSetup = setup.use
export const getSetup = setup.get

export const changeSetup = (change: Partial<Setup>): void => {
  setup.set((now) => ({ ...now, ...change }))
  sessionStorage.setItem(key, JSON.stringify(setup.get()))
}

export const beginSetup = (start: Partial<Setup>): void => {
  setup.set(fresh)
  changeSetup(start)
}

/** Puts somebody back where they closed the browser. */
export const resumeSetup = (session: SessionState | undefined): void => {
  const { mode } = setup.get()
  const isNew = session?.state === 'setup' && mode !== 'first'
  const isBack = session?.state === 'factor' && session.me.role.base === 'owner' && mode === 'later'
  if (!isNew && !isBack) return
  beginSetup({ mode: 'first', reached: isBack ? 2 : 0 })
}

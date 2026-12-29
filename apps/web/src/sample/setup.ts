import type { SessionState } from '@let-there-be/shared'
import { createStore } from '../app/store'
import { setScenario } from './scenario'

/** The steps of docs/FIRST-RUN.md section 1, as they stand in the address. */
export const setupSteps = [
  'language',
  'account',
  'factor',
  'look',
  'host',
  'data',
  'domain',
  'app',
  'progress',
  'done',
] as const
export type SetupStep = (typeof setupSteps)[number]

/** Steps that can wait on Home. */
export const laterSteps = ['host', 'data', 'domain'] as const
type LaterStep = (typeof laterSteps)[number]

export interface Invitation {
  token: string
  name: string
  /** They had an account already and lost the way in. */
  back: boolean
}

export interface Setup {
  /** `later`: one step opened from Home. */
  mode: 'first' | 'invited' | 'later'
  /** How far somebody has come. */
  reached: number
  /** The link somebody came with. Works once. */
  invitation?: Invitation | undefined
  host: 'proxmox' | 'here' | 'none'
  data: string
  backups: string
  domain: string
  app?: string
  finished: readonly LaterStep[]
  /** Not wanted, not even later. */
  hidden: readonly LaterStep[]
  /** The light has come on once. */
  lit: boolean
}

const fresh: Setup = {
  mode: 'later',
  reached: 0,
  host: 'proxmox',
  data: 'tank',
  backups: 'backup',
  domain: '',
  finished: [],
  hidden: [],
  lit: false,
}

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
  // On the first day there are no apps yet, made up or not.
  setScenario('first')
  beginSetup({ mode: 'first', reached: isBack ? 2 : 0 })
}

/** The steps somebody goes through. Invited people only set up themselves. */
export const stepsOf = (mode: Setup['mode']): readonly SetupStep[] =>
  mode === 'invited' ? setupSteps.slice(0, 4) : setupSteps

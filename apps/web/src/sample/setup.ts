import { createStore } from '../app/store'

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

export interface Setup {
  /** `later`: one step opened from Home. */
  mode: 'first' | 'invited' | 'later'
  /** How far somebody has come. */
  reached: number
  name: string
  /** The prototype never keeps a password, only that there is one. */
  hasPassword: boolean
  factor?: 'passkey' | 'code' | undefined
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
  name: '',
  hasPassword: false,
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

export const beginSetup = (mode: 'first' | 'invited'): void => {
  setup.set(fresh)
  changeSetup({ mode, name: mode === 'invited' ? 'Anna' : '' })
}

/** The steps somebody goes through. Invited people only set up themselves. */
export const stepsOf = (mode: Setup['mode']): readonly SetupStep[] =>
  mode === 'invited' ? setupSteps.slice(0, 4) : setupSteps

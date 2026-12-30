import { createStore } from '../store'

interface HelperPanelState {
  open: boolean
  /** The conversation that goes on. Stays while somebody looks at other pages. */
  chat?: string | undefined
  /** The page they last asked from. On another one there are other suggestions. */
  askedAt?: string | undefined
}

/** Undefined until somebody opens it: only then is it fetched. */
const state = createStore<HelperPanelState | undefined>(undefined)
export const useHelperPanel = state.use

export const changeHelper = (next: Partial<HelperPanelState>): void => {
  state.set((before) => ({ open: true, ...before, ...next }))
}
export const toggleHelper = (): void => {
  changeHelper({ open: !state.get()?.open })
}
/** When somebody else signs in, it begins anew. */
export const forgetHelper = (): void => {
  state.set(undefined)
}

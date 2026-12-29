import { createStore } from '../store'

const state = createStore<'unused' | 'open' | 'closed'>('unused')
export const useShortcutsState = state.use
export const openShortcuts = (): void => {
  state.set('open')
}
export const closeShortcuts = (): void => {
  state.set('closed')
}

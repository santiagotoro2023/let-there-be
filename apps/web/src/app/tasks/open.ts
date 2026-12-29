import { createStore } from '../store'

/** The sheet with all tasks, or with one of them opened. */
const state = createStore<{ open: boolean; id?: string | undefined } | undefined>(undefined)
export const useTasksState = state.use
export const openTasks = (id?: string): void => {
  state.set({ open: true, id })
}
export const closeTasks = (): void => {
  state.set({ open: false })
}

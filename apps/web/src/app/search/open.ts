import { createStore } from '../store'

const open = createStore(false)
export const useSearchOpen = open.use
export const openSearch = (): void => {
  open.set(true)
}
export const closeSearch = (): void => {
  open.set(false)
}

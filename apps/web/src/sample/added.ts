import type { Category } from '../app/categories'
import { createStore } from '../app/store'

/** An app that was connected in this visit. */
export interface AddedApp {
  id: string
  name: string
  address: string
  category: Category
}

const added = createStore<readonly AddedApp[]>([])

export const addApp = (app: AddedApp): void => {
  added.set((before) => [...before.filter(({ id }) => id !== app.id), app])
}
export const useAdded = added.use

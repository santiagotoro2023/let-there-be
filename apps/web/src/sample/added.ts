import { useSyncExternalStore } from 'react'
import type { Category } from '../app/categories'

/** An app that was connected in this visit. */
export interface AddedApp {
  id: string
  name: string
  address: string
  category: Category
}

let added: readonly AddedApp[] = []
const listeners = new Set<() => void>()

export function addApp(app: AddedApp): void {
  added = [...added.filter(({ id }) => id !== app.id), app]
  listeners.forEach((listener) => {
    listener()
  })
}

export const useAdded = (): readonly AddedApp[] =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => added,
  )

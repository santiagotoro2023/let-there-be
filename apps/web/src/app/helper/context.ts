import { useEffect } from 'react'
import type { Part } from '../../sample/chats'
import { createStore } from '../store'

export interface Suggestion {
  question: string
  answer: readonly Part[]
}

/** What the helper sees of a page: readable facts, never credentials (docs/HELPER.md). */
export interface PageContext {
  name: string
  suggestions: readonly Suggestion[]
}

const context = createStore<PageContext | undefined>(undefined)
export const usePageContext = context.use

/** A page tells the helper what it shows. */
export function useTellHelper(page: PageContext | undefined): void {
  useEffect(() => {
    context.set(page)
    return () => {
      context.set(undefined)
    }
  }, [page])
}

const open = createStore(false)
export const useHelperOpen = open.use
export const toggleHelper = (): void => {
  open.set((now) => !now)
}
export const closeHelper = (): void => {
  open.set(false)
}

import type { HostScope } from '@let-there-be/shared'
import { createStore } from '../../app/store'

/** How far somebody has come. It survives a reload; the server knows the line itself. */
interface Guide {
  scope: HostScope
  /** Of the line for the shell. */
  pairing?: string | undefined
  /** What the host has become here. */
  app?: string | undefined
}

const key = 'let-there-be.host-guide'
const stored = sessionStorage.getItem(key)
const guide = createStore<Guide>(stored ? (JSON.parse(stored) as Guide) : { scope: 'own' })
export const useGuide = guide.use

export function changeGuide(change: Partial<Guide>): void {
  guide.set((now) => ({ ...now, ...change }))
  sessionStorage.setItem(key, JSON.stringify(guide.get()))
}
export function clearGuide(): void {
  guide.set({ scope: 'own' })
  sessionStorage.removeItem(key)
}

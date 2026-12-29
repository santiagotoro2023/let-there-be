import { useSyncExternalStore } from 'react'

/** The states in which the prototype can be looked at. Chosen in the status bar. */
export const scenarios = ['well', 'problems', 'first'] as const
export type Scenario = (typeof scenarios)[number]

const key = 'let-there-be.sample'
const isScenario = (value: string | null): value is Scenario =>
  scenarios.some((scenario) => scenario === value)

const stored = sessionStorage.getItem(key)
let current: Scenario = isScenario(stored) ? stored : 'well'
const listeners = new Set<() => void>()

export function setScenario(next: Scenario): void {
  current = next
  sessionStorage.setItem(key, next)
  listeners.forEach((listener) => {
    listener()
  })
}

export const useScenario = (): Scenario =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )

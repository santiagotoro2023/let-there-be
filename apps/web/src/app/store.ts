import { useSyncExternalStore } from 'react'

/** A value that several parts of the page share until it is reloaded. */
export function createStore<Value>(initial: Value) {
  let current = initial
  const listeners = new Set<() => void>()
  const get = () => current
  return {
    get,
    set: (next: Value | ((before: Value) => Value)): void => {
      current = typeof next === 'function' ? (next as (before: Value) => Value)(current) : next
      listeners.forEach((listener) => {
        listener()
      })
    },
    listen: (listener: () => void): void => {
      listeners.add(listener)
    },
    use: (): Value =>
      useSyncExternalStore((listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }, get),
  }
}

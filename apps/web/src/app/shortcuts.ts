import { useEffect, useRef } from 'react'

type Handler = (event: KeyboardEvent) => void
const handlers = new Map<string, Handler[]>()

const typesInto = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

let started = ''
let startedAt = 0
/** How long "g" waits for its second letter. */
const patience = 1200

function nameOf(event: KeyboardEvent): string {
  const key = event.key.toLowerCase()
  if (event.ctrlKey || event.metaKey) return `ctrl ${key}`
  if (event.altKey) return `alt ${key}`
  return started && event.timeStamp - startedAt < patience ? `${started} ${key}` : key
}

function onKey(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.repeat) return
  const withModifier = event.ctrlKey || event.metaKey || event.altKey
  // Single letters are text while somebody types.
  if (!withModifier && typesInto(event.target)) return
  const name = nameOf(event)
  started = ''
  const handler = handlers.get(name)?.at(-1)
  if (handler) {
    event.preventDefault()
    handler(event)
  } else if (name === 'g') {
    started = 'g'
    startedAt = event.timeStamp
  }
}

/**
 * Runs `handler` on "ctrl b", "/", "?", "alt n" or "g m". The last one mounted wins, so a dialog can
 * take over a key from the page below it.
 */
export function useShortcut(name: string | undefined, handler: Handler): void {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })
  useEffect(() => {
    if (!name) return
    if (handlers.size === 0) window.addEventListener('keydown', onKey)
    const run: Handler = (event) => {
      latest.current(event)
    }
    handlers.set(name, [...(handlers.get(name) ?? []), run])
    return () => {
      const rest = (handlers.get(name) ?? []).filter((other) => other !== run)
      if (rest.length > 0) handlers.set(name, rest)
      else handlers.delete(name)
      if (handlers.size === 0) window.removeEventListener('keydown', onKey)
    }
  }, [name])
}

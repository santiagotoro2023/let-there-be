/**
 * For an effect that may run only once, such as opening something that works one time. During
 * development React mounts everything twice; the first time is over before this begins.
 */
export function soon(start: () => () => void, afterMs = 0): () => void {
  let stop: (() => void) | undefined
  const timer = setTimeout(() => {
    stop = start()
  }, afterMs)
  return () => {
    clearTimeout(timer)
    stop?.()
  }
}

/** Whoever walks along the tabs with the arrow keys must not be pulled into one of them. */
export const mayTakeFocus = (): boolean =>
  !document.activeElement?.matches('[role="tab"]:focus-visible')

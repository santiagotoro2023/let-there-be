import type { WidgetSize } from '../../ui'
import { widgets, type WidgetId } from '../../widgets/registry'

export interface Placed {
  id: WidgetId
  size: WidgetSize
}

/** What every Home starts with (D18). */
export const standard: readonly Placed[] = [
  { id: 'attention', size: { w: 4, h: 2 } },
  { id: 'unfinished', size: { w: 4, h: 2 } },
  { id: 'favourites', size: { w: 4, h: 1 } },
  { id: 'load', size: { w: 2, h: 2 } },
  { id: 'running', size: { w: 2, h: 2 } },
  { id: 'recent', size: { w: 4, h: 2 } },
]

/** Without the server load, the rest closes ranks. */
export const standardForOthers: readonly Placed[] = [
  { id: 'attention', size: { w: 4, h: 2 } },
  { id: 'favourites', size: { w: 4, h: 1 } },
  { id: 'running', size: { w: 2, h: 2 } },
  { id: 'recent', size: { w: 2, h: 2 } },
]

const key = 'let-there-be.home'

/** Undefined if nothing usable is there. Keeps what is known and leaves out the rest, so that an old or foreign entry breaks nothing. */
export function readLayout(stored: unknown): readonly Placed[] | undefined {
  if (!Array.isArray(stored)) return undefined
  const seen = new Set<string>()
  return (stored as Partial<Placed>[]).flatMap(({ id, size }) => {
    if (!id || !(id in widgets) || seen.has(id)) return []
    const { sizes } = widgets[id]
    const known = sizes.find(({ w, h }) => w === size?.w && h === size.h) ?? sizes[0]
    seen.add(id)
    return [{ id, size: known }]
  })
}

/** Undefined as long as somebody has the standard. */
export function loadLayout(): readonly Placed[] | undefined {
  try {
    return readLayout(JSON.parse(localStorage.getItem(key) ?? 'null'))
  } catch {
    // Unreadable or storage forbidden: the standard is always good.
    return undefined
  }
}

export function saveLayout(layout: readonly Placed[] | undefined): void {
  try {
    if (layout) localStorage.setItem(key, JSON.stringify(layout))
    else localStorage.removeItem(key)
  } catch {
    // Storage forbidden: the order then lasts until the page closes.
  }
}

import type { PlacedWidget } from '../../app/preferences'
import type { WidgetSize } from '../../ui'
import { widgets, type WidgetId } from '../../widgets/registry'

export interface Placed {
  id: WidgetId
  size: WidgetSize
}

/** What every Home starts with (D18). */
export const standard: readonly Placed[] = [
  { id: 'attention', size: { w: 4, h: 2 } },
  { id: 'favourites', size: { w: 4, h: 1 } },
  { id: 'running', size: { w: 2, h: 2 } },
  { id: 'recent', size: { w: 2, h: 2 } },
]

/** Their apps and what they did in them. Nothing about what runs. */
export const standardForOthers: readonly Placed[] = [
  { id: 'attention', size: { w: 4, h: 2 } },
  { id: 'favourites', size: { w: 4, h: 1 } },
  { id: 'recent', size: { w: 4, h: 2 } },
]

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

/** For saving: what this version does not know keeps its place for later. */
export const withUnknown = (
  layout: readonly Placed[],
  stored: readonly PlacedWidget[] | null,
): readonly PlacedWidget[] => [...layout, ...(stored ?? []).filter(({ id }) => !(id in widgets))]

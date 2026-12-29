import type { PlacedWidget } from '../../app/preferences'
import type { WidgetSize } from '../../ui'
import { widgets, type WidgetId } from '../../widgets/registry'

export interface Placed {
  id: string
  kind: WidgetId
  size: WidgetSize
  settings?: PlacedWidget['settings']
}

const place = (kind: WidgetId, w: WidgetSize['w'], h: WidgetSize['h']): Placed => ({
  ...{ id: kind, kind, size: { w, h } },
})

/** What every Home starts with (D18). */
export const standard: readonly Placed[] = [
  place('attention', 4, 2),
  place('favourites', 4, 1),
  place('running', 2, 2),
  place('recent', 2, 2),
]

/** Their apps and what they did in them. Nothing about what runs. */
export const standardForOthers: readonly Placed[] = [
  place('attention', 4, 2),
  place('favourites', 4, 1),
  place('recent', 4, 2),
]

/** `note:k3f9` is a note. Undefined for a kind that this version does not have. */
const kindOf = (id: string): WidgetId | undefined => {
  const [kind = ''] = id.split(':')
  return kind in widgets ? (kind as WidgetId) : undefined
}

/** Undefined if nothing usable is there. Keeps what is known and leaves out the rest, so that an old or foreign entry breaks nothing. */
export function readLayout(stored: unknown): readonly Placed[] | undefined {
  if (!Array.isArray(stored)) return undefined
  const seen = new Set<string>()
  return (stored as Partial<PlacedWidget>[]).flatMap(({ id, size, settings }) => {
    const kind = id && kindOf(id)
    if (!id || !kind || seen.has(id)) return []
    const { sizes } = widgets[kind]
    const known = sizes.find(({ w, h }) => w === size?.w && h === size.h) ?? sizes[0]
    seen.add(id)
    return [{ id, kind, size: known, ...(settings && { settings }) }]
  })
}

/** For saving: what this version does not know keeps its place for later. */
export const toStore = (
  layout: readonly Placed[],
  stored: readonly PlacedWidget[] | null,
): PlacedWidget[] => [
  ...layout.map(({ id, size, settings }) => ({ id, size, ...(settings && { settings }) })),
  ...(stored ?? []).filter(({ id }) => !kindOf(id)),
]

/** An ID that no other widget or page here has. */
export const newId = (of: string): string =>
  `${of}${crypto.getRandomValues(new Uint32Array(1))[0]?.toString(36) ?? ''}`

/** How somebody has arranged a table. What is not there is as we made it. */
export interface Arrangement {
  /** The columns after the first. */
  order?: readonly string[] | undefined
  hidden?: readonly string[] | undefined
  /** Of those that only show when somebody wants them. */
  shown?: readonly string[] | undefined
  /** In pixels as in DESIGN.md. Without one, a column is as wide as it has to be. */
  widths?: Readonly<Record<string, number>> | undefined
  sort?: { id: string; desc: boolean } | undefined
}

export const columnLimits = { min: 60, max: 800 } as const

/**
 * All columns in their order. The first one stays where it is and cannot be hidden: it names the
 * entry and leads to it. A column that somebody's order does not know yet comes last.
 */
export function ordered<Column extends { id: string }>(
  columns: readonly Column[],
  { order = [] }: Arrangement,
): Column[] {
  const [first, ...rest] = columns
  if (!first) return []
  const placeOf = ({ id }: Column) => {
    const place = order.indexOf(id)
    return place < 0 ? order.length : place
  }
  return [first, ...rest.sort((one, other) => placeOf(one) - placeOf(other))]
}

interface Known {
  id: string
  /** Only shows when somebody wants it. */
  extra?: boolean | undefined
}

export const isShown = (
  { hidden = [], shown = [] }: Arrangement,
  { id, extra }: Known,
  place: number,
): boolean => place === 0 || (extra ? shown.includes(id) : !hidden.includes(id))

/** With one column more or less. */
export function show(now: Arrangement, { id, extra }: Known, on: boolean): Arrangement {
  const key = extra ? 'shown' : 'hidden'
  const others = (now[key] ?? []).filter((one) => one !== id)
  return { ...now, [key]: on === Boolean(extra) ? [...others, id] : others }
}

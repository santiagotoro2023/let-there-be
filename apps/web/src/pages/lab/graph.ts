/** Everything of the lab and what it needs. Drawn on the map from left to right. */
export interface Thing {
  id: string
  name: string
  column: number
  needs: readonly string[]
}

const walk = (start: string, next: (id: string) => readonly string[]): ReadonlySet<string> => {
  const found = new Set<string>()
  const open = [...next(start)]
  for (let id = open.pop(); id !== undefined; id = open.pop()) {
    if (id === start || found.has(id)) continue
    found.add(id)
    open.push(...next(id))
  }
  return found
}

/** What `id` cannot work without, also indirectly. */
export function neededBy(things: readonly Thing[], id: string): ReadonlySet<string> {
  const byId = new Map(things.map((thing) => [thing.id, thing.needs]))
  return walk(id, (one) => byId.get(one) ?? [])
}

/** What stops when `id` stops, also indirectly. */
export function stopsWith(things: readonly Thing[], id: string): ReadonlySet<string> {
  return walk(id, (one) =>
    things.filter(({ needs }) => needs.includes(one)).map((thing) => thing.id),
  )
}

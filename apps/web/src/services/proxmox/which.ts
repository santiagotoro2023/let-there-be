import type { AnyListKind } from '@let-there-be/shared'

/** Which list, of the host or of the firewall of one machine. */
export interface Which {
  kind: AnyListKind
  node?: string | undefined
  /** Whose firewall it belongs to. */
  machine?: string | undefined
  in?: string | undefined
}

/** As the server wants to hear it. */
export const queryOf = ({ kind, node, machine, in: parent }: Which): Record<string, string> => ({
  ...{ kind },
  ...(node !== undefined && { node }),
  ...(machine !== undefined && { id: machine }),
  ...(parent !== undefined && { in: parent }),
})
/** The same with one of its entries. For a machine, `id` is the machine. */
export const entryOf = (which: Which, id: string) => ({
  ...queryOf(which),
  ...(which.machine === undefined ? { id } : { entry: id }),
})
export const readsOf = ({ machine }: Which) =>
  machine === undefined
    ? ({ list: 'list', entry: 'entry' } as const)
    : ({ list: 'firewall', entry: 'firewall-entry' } as const)

type What = 'make' | 'change' | 'delete'
/** What is confirmed and stands in the log. The firewall belongs to whoever manages the machine. */
export const deedOf = (which: Which, what: What, id: string) => {
  const { kind, machine, in: parent } = which
  return machine === undefined
    ? { action: `entry.${what}`, object: [kind, parent, id].filter(Boolean).join('/') }
    : { action: `firewall.${what}`, object: machine }
}
export const mayIn = ({ machine }: Which, what: What): string =>
  `${machine === undefined ? 'entry' : 'firewall'}.${what}`

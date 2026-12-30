import type { HostCard } from '@let-there-be/shared'

/** NVIDIA and AMD, by the number each maker has on the PCI bus. Those are the cards Ollama brings support for. */
const makers = ['10de:', '1002:']
const rank = ({ code }: HostCard) => {
  const at = makers.findIndex((maker) => code.toLowerCase().startsWith(maker))
  return at === -1 ? makers.length : at
}

/** The most useful one first. Those that are equally useful stay in the order of the host. */
export const byUse = (cards: readonly HostCard[]): HostCard[] =>
  [...cards].sort((one, other) => rank(one) - rank(other))

/**
 * The one to propose. Any other card is left to somebody's own choice: it is often the one that the
 * screen of the host hangs on.
 */
export const proposed = (cards: readonly HostCard[]): HostCard | undefined =>
  byUse(cards).find((one) => rank(one) < makers.length)

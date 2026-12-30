import type { App } from '@let-there-be/shared'

const four = String.raw`(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|(?=\/|$))){4}`
const plain4 = new RegExp(`^${four}$`)
const network4 = new RegExp(`^${four}\\/(?:3[0-2]|[12]?\\d)$`)
const plain6 = /^(?=.*:.*:)[\da-f:]{2,39}$/i
const network6 = /^(?=.*:.*:)[\da-f:]{2,39}\/(?:12[0-8]|1[01]\d|\d?\d)$/i

export const isAddress = (text: string) => plain4.test(text) || plain6.test(text)
export const isNetwork = (text: string) => network4.test(text) || network6.test(text)
export const isPlace = (text: string) => isAddress(text) || isNetwork(text)
export const isHostName = (text: string) =>
  /^(?=.{1,253}$)[a-z\d]([a-z\d.-]*[a-z\d])?$/i.test(text) && /[a-z]/i.test(text)

/** People separate them with commas, spaces or lines. */
export const partsOf = (text: string): string[] => text.split(/[\s,;]+/).filter(Boolean)

/** `10.0.0.5/32` is one machine, and nobody writes it like that. */
export const shortPlace = (place: string) =>
  place.replace(/^([\d.]+)\/32$|^([\da-f:]+)\/128$/i, '$1$2')

export interface KnownPlace {
  address: string
  /** The apps there. */
  names: string[]
}

/** The machines that the apps here run on, as far as their addresses say so. */
export function placesOf(apps: readonly Pick<App, 'name' | 'address'>[]): KnownPlace[] {
  const found = new Map<string, string[]>()
  for (const { name, address } of apps) {
    const host = URL.canParse(address) ? new URL(address).hostname.replace(/^\[|\]$/g, '') : ''
    if (isAddress(host)) found.set(host, [...(found.get(host) ?? []), name])
  }
  return [...found].map(([address, names]) => ({ address, names }))
}

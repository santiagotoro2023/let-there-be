import { BlockList, isIPv4, isIPv6 } from 'node:net'
import type { Networks, Zone } from '@let-there-be/shared'

/** Node writes an IPv4 address as ::ffff:10.0.0.5 when it listens on both kinds. */
export const plainAddress = (address: string): string =>
  address
    .toLowerCase()
    .replace(/^::ffff:(?=\d+\.)/, '')
    .replace(/%.*$/, '')

function holds(ranges: readonly string[], address: string): boolean {
  const list = new BlockList()
  for (const range of ranges) {
    const [start = '', bits] = range.split('/')
    list.addSubnet(start, Number(bits), isIPv4(start) ? 'ipv4' : 'ipv6')
  }
  return isIPv6(address) ? list.check(address, 'ipv6') : list.check(address, 'ipv4')
}

export interface Caller {
  /** Who opened the connection. */
  peer: string
  /** Whom a trusted proxy names, otherwise the same. */
  client: string
  /** Whether the connection carries the headers of a proxy. */
  forwarded: boolean
  /** The address behind which Docker hides visitors, if it does (`http/bridge.ts`). */
  bridge?: string | undefined
}

/**
 * From where somebody comes (docs/SECURITY.md section 2). Every doubt ends at the internet:
 * whatever is wrong with the proxy must never make a stranger look like somebody at home.
 */
export function zoneOf(
  { peer, client, forwarded, bridge }: Caller,
  proxies: readonly string[],
  ranges: Networks['ranges'],
): Zone {
  const trusted = proxies.includes(plainAddress(peer))
  // A proxy nobody told us about, or one that does not say for whom it speaks.
  if (forwarded !== trusted) return 'internet'
  const address = plainAddress(client)
  if (!isIPv4(address) && !isIPv6(address)) return 'internet'
  if (address === bridge) return 'internet'
  if (holds(ranges.vpn, address)) return 'vpn'
  return holds(ranges.home, address) ? 'home' : 'internet'
}

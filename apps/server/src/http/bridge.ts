import { existsSync, readFileSync } from 'node:fs'

/** The address of the default route in what Linux tells about its network. */
export function gatewayIn(routes: string): { device: string; address: string } | undefined {
  for (const line of routes.split('\n').slice(1)) {
    const [device = '', target, gateway = ''] = line.trim().split(/\s+/)
    if (target !== '00000000' || gateway === '00000000') continue
    // Four bytes, the last one first.
    const address = [...Buffer.from(gateway, 'hex')].reverse().join('.')
    return { device, address }
  }
  return undefined
}

/**
 * Whoever changes `network_mode: host` in compose.yaml puts Docker's bridge in between. Some
 * visitors then arrive with the bridge's own address, whoever they are, also from the internet.
 * Gives back that address. Undefined if the app stands in the network itself.
 */
export function dockerBridge(): string | undefined {
  try {
    if (!existsSync('/.dockerenv')) return undefined
    const gateway = gatewayIn(readFileSync('/proc/net/route', 'utf8'))
    if (!gateway) return undefined
    const read = (file: string) =>
      readFileSync(`/sys/class/net/${gateway.device}/${file}`, 'utf8').trim()
    // The cable of a container ends in another one on the host. A real one ends in itself.
    return read('iflink') === read('ifindex') ? undefined : gateway.address
  } catch {
    return undefined
  }
}

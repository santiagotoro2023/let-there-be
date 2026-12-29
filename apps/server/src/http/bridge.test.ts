import { expect, it } from 'vitest'
import { zoneOf } from '../core/zones.ts'
import { dockerBridge, gatewayIn } from './bridge.ts'

// As a container of Docker 29 sees it.
const routes = `Iface	Destination	Gateway 	Flags	RefCnt	Use	Metric	Mask		MTU	Window	IRTT
eth0	000011AC	00000000	0001	0	0	0	0000FFFF	0	0	0
eth0	00000000	010011AC	0003	0	0	0	00000000	0	0	0
`

it("SECURITY 2: finds the address behind which Docker's bridge hides visitors", () => {
  expect(gatewayIn(routes)).toEqual({ device: 'eth0', address: '172.17.0.1' })
  expect(gatewayIn(routes.split('\n').slice(0, 2).join('\n'))).toBeUndefined()
  expect(gatewayIn('')).toBeUndefined()
  // Tests do not run in a container of ours.
  expect(dockerBridge()).toBeUndefined()
})

it('SECURITY 2: nobody hidden behind it counts as somebody at home', () => {
  const ranges = { home: ['172.16.0.0/12'], vpn: ['172.17.0.0/16'] }
  const caller = { peer: '::ffff:172.17.0.1', client: '172.17.0.1', forwarded: false }
  expect(zoneOf(caller, [], ranges)).toBe('vpn')
  const hidden = { ...caller, bridge: '172.17.0.1' }
  expect(zoneOf(hidden, [], ranges)).toBe('internet')
  // NGINX on the same machine: it says for whom it speaks, or it is a stranger too.
  const proxies = ['172.17.0.1']
  const named = { ...hidden, client: '172.20.0.9', forwarded: true }
  expect(zoneOf(named, proxies, ranges)).toBe('home')
  expect(zoneOf({ ...hidden, forwarded: true }, proxies, ranges)).toBe('internet')
})

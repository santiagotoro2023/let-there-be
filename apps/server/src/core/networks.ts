import { BlockList, isIPv4 } from 'node:net'
import type { InternetChecks, Networks, Zone, ZoneChange } from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { users } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import type { Core } from './core.ts'
import { hasFactor } from './factors.ts'
import { lookAtCertificate } from './http.ts'
import { mayEnter, type Viewer } from './sessions.ts'
import { getSetting, networkSettings, setSetting } from './settings.ts'
import { zoneOf, type Caller } from './zones.ts'

/** Ranges that nobody on the internet can have. The fourth is what some VPNs give out. */
const closed: readonly (readonly [string, number])[] = [
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['::1', 128],
]

/** Whether everything in the range is out of reach for strangers. */
export function isClosed(range: string): boolean {
  const [start = '', bits = ''] = range.split('/')
  const family = isIPv4(start) ? 'ipv4' : 'ipv6'
  return closed.some(([net, length]) => {
    if (isIPv4(net) !== (family === 'ipv4') || Number(bits) < length) return false
    const list = new BlockList()
    list.addSubnet(net, length, family)
    return list.check(start, family)
  })
}

/** How the request that wants the change has arrived. */
export interface Arrival {
  caller: Caller
  proxies: readonly string[]
}

/** Saves, unless whoever is changing it would find the door closed behind them. */
function save(core: Core, viewer: Viewer, { caller, proxies }: Arrival, next: Networks): void {
  const zone = zoneOf(caller, proxies, next.ranges)
  const { role, session } = viewer
  // `mayEnter` reads the settings, so they are saved first. Throwing takes them back.
  core.db.transaction(() => {
    setSetting(core, networkSettings, next)
    const { open, administration } = next[zone]
    const stays = open && administration && mayEnter(core, { role, method: session.method, zone })
    if (stays !== true) throw new Problem('conflict', { detail: 'locked_out' })
  })
}

/** An admin sorts the networks of the house. Only an owner can call a part of the internet "home". */
export function changeRanges(
  core: Core,
  viewer: Viewer,
  arrival: Arrival,
  ranges: Networks['ranges'],
): void {
  const now = getSetting(core, networkSettings)
  const known = new Set([...now.ranges.home, ...now.ranges.vpn])
  const added = [...ranges.home, ...ranges.vpn].filter((range) => !known.has(range))
  if (viewer.role.base !== 'owner' && !added.every(isClosed)) {
    throw new Problem('forbidden', { detail: 'public_range' })
  }
  save(core, viewer, arrival, { ...now, ranges })
}

export async function changeZone(
  core: Core,
  viewer: Viewer,
  arrival: Arrival,
  zone: Zone,
  change: ZoneChange,
): Promise<void> {
  if (zone === 'internet' && change.secondFactor === 'role') {
    throw new Problem('invalid', { detail: 'secondFactor' })
  }
  if (zone === 'internet' && change.open) {
    const { certificate, without, proxy, backup } = await checkInternet(core, arrival)
    if (!certificate || without.length > 0 || !proxy || !backup) {
      throw new Problem('conflict', { detail: 'checks' })
    }
  }
  // Read after the checks: they take a while, and somebody else may have changed something.
  const now = getSetting(core, networkSettings)
  save(
    core,
    viewer,
    arrival,
    networkSettings.schema.parse({ ...now, [zone]: { ...now[zone], ...change } }),
  )
}

/** The checklist before the internet is let in (docs/SECURITY.md section 2). */
export async function checkInternet(
  core: Core,
  { caller, proxies }: Arrival,
): Promise<InternetChecks> {
  const active = core.db.select().from(users).where(eq(users.state, 'active')).all()
  return {
    certificate: await hasGoodCertificate(core),
    without: active.filter(({ id }) => !hasFactor(core, id)).map((user) => user.displayName),
    proxy: caller.forwarded && proxies.includes(caller.peer) && caller.client !== caller.peer,
    // There are no backups yet, so this door stays closed. They come with point 8 of phase 2.
    backup: false,
  }
}

async function hasGoodCertificate({ origin, allowLocal }: Core): Promise<boolean> {
  if (origin.protocol !== 'https:') return false
  try {
    return (await lookAtCertificate(origin, allowLocal)).trusted
  } catch {
    // Not reachable at its own address is no better than a wrong certificate.
    return false
  }
}

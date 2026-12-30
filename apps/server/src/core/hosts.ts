import { createHash, randomBytes, randomUUIDv7 } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  brand,
  type HostReport,
  type HostScope,
  type NewApp,
  type Pairing,
} from '@let-there-be/shared'
import { Problem } from '../problem.ts'
import { record } from './activity.ts'
import type { Apps } from './apps.ts'
import type { Core } from './core.ts'
import { publish } from './events.ts'
import { isForbiddenAddress, lookAtCertificate } from './http.ts'
import { administrates, hashOf, type Viewer } from './sessions.ts'
import { plainAddress } from './zones.ts'

const script = readFileSync(
  join(import.meta.dirname, '../../../../deploy/add-proxmox-host.sh'),
  'utf8',
)
const minutes = 30
const over = `#!/usr/bin/env bash
echo 'This line was used already, or is older than half an hour. Make a new one in ${brand.name}.' >&2
exit 1
`

interface Open {
  id: string
  /** Only what it becomes: whoever reads our memory cannot use it. */
  codeHash: string
  scope: HostScope
  line: string
  pin: string
  until: Date
  /** Whoever asked for it, with the rights they have by then. */
  lookAgain: () => Viewer | undefined
  app: string | null
}

/**
 * Connects a Proxmox host with one line in its shell (docs/SECURITY.md section 12). The code in it is
 * worth as much as the admin who asked for it, for half an hour and once.
 */
export class Hosts {
  readonly #core: Core
  readonly #apps: Apps
  readonly #port: number
  readonly #open = new Map<string, Open>()

  /** @param port Where Proxmox answers. Only in a test it is another one. */
  constructor(core: Core, apps: Apps, port = 8006) {
    this.#core = core
    this.#port = port
    this.#apps = apps
  }

  async begin(scope: HostScope, lookAgain: Open['lookAgain']): Promise<Pairing> {
    const { origin, now } = this.#core
    for (const [id, { until }] of this.#open) if (until < now()) this.#open.delete(id)
    const code = randomBytes(24).toString('base64url')
    const pin = await this.#pin()
    const url = `${origin.origin}/api/hosts/pairings/${code}`
    const check = pin && ` --insecure --pinnedpubkey '${pin}'`
    // Not "curl | bash": the script asks something, and a line that breaks off runs nothing.
    const line = `bash -c "$(curl -fsS${check} ${url}/script)"`
    const until = new Date(now().getTime() + minutes * 60_000)
    const id = randomUUIDv7()
    const open = { id, codeHash: hashOf(code), scope, line, pin, until, lookAgain, app: null }
    this.#open.set(id, open)
    return describe(open)
  }

  find(id: string): Pairing {
    const open = this.#open.get(id)
    if (!open || (open.until < this.#core.now() && !open.app)) throw new Problem('not_found')
    return describe(open)
  }

  /** The script with what it has to know. */
  script(code: string): string {
    const open = this.#find(code)
    // Runs in a shell, where "404" would tell nobody what to do. It says the same of every wrong code.
    if (!open) return over
    const { scope, pin } = open
    const { origin } = this.#core
    // One for each installation, so that connecting again replaces its key and no other one.
    const name = createHash('sha256').update(origin.origin).digest('hex').slice(0, 8)
    const values = {
      ...{ scope, pin, name },
      report_to: `${origin.origin}/api/hosts/pairings/${code}`,
    }
    const lines = Object.entries(values).map(([key, value]) => `${key}='${value}'`)
    return script.replace('\n', `\n${lines.join('\n')}\n`)
  }

  /** The host has answered. It is only believed after we have reached it with what it says. */
  async join(code: string, report: HostReport, from: string): Promise<void> {
    const open = this.#byCode(code)
    const viewer = open.lookAgain()
    if (!viewer || !administrates(this.#core, viewer)) throw new Problem('signed_out')
    // Before anything that takes time: the second one of two at once is too late.
    open.codeHash = ''
    try {
      const { address, fingerprint } = await this.#reach(report, from)
      open.app = await this.#apps.adopt(viewer, appOf(report, { address, fingerprint }))
    } catch (error) {
      open.codeHash = hashOf(code)
      throw error
    }
    record(this.#core, {
      ...{ userId: viewer.session.userId, kind: 'host.connected', app: open.app },
      ...{ thing: report.node, details: { scope: report.scope }, from: viewer.zone, address: from },
    })
    publish(this.#core, ['/hosts'], (other) => administrates(this.#core, other))
  }

  /**
   * For whoever stands at the console of this machine, who could give themselves any account anyway
   * (docs/SECURITY.md section 12). So the host is there before the first account is.
   *
   * @param own The machine on that host that this app runs on.
   */
  async joinAtConsole(report: HostReport, own: string | null): Promise<string> {
    const app = await this.#apps.adopt('console', appOf(report, await this.#reach(report)))
    if (own !== null) this.#apps.change('console', app, { settings: { own } })
    record(this.#core, {
      ...{ userId: null, kind: 'host.connected', app, thing: report.node },
      ...{ details: { scope: report.scope }, from: 'console' },
    })
    return app
  }

  /** The address it called from is the one that surely works. Behind it may stand a router. */
  async #reach({ addresses, fingerprint }: HostReport, from?: string) {
    const caller = from === undefined ? undefined : plainAddress(from)
    const all = [...new Set([...addresses.filter((one) => one === caller), ...addresses])]
    for (const one of all) {
      if (!this.#core.allowLocal && isForbiddenAddress(one)) continue
      const url = new URL(`https://${one.includes(':') ? `[${one}]` : one}:${String(this.#port)}/`)
      const seen = await lookAtCertificate(url, this.#core.allowLocal).catch(() => undefined)
      if (seen?.fingerprint === fingerprint) return { address: url.href, fingerprint }
    }
    throw new Problem('unreachable', { detail: 'host' })
  }

  /**
   * What the host has to see when it calls us: the key of our certificate. Nobody types it, so it can
   * be compared where a person would only have clicked past a warning.
   */
  async #pin(): Promise<string> {
    const { origin, allowLocal } = this.#core
    if (origin.protocol !== 'https:') return ''
    // Some routers do not let anybody back in under their own name. Then curl checks as it always does.
    const seen = await lookAtCertificate(origin, allowLocal).catch(() => undefined)
    return !seen || seen.trusted ? '' : seen.key
  }

  #find(code: string): Open | undefined {
    const hash = hashOf(code)
    const open = [...this.#open.values()].find((one) => one.codeHash === hash)
    return open && open.until >= this.#core.now() ? open : undefined
  }

  #byCode(code: string): Open {
    const open = this.#find(code)
    if (!open) throw new Problem('not_found')
    return open
  }
}

const appOf = (
  { token, secret }: HostReport,
  found: { address: string; fingerprint: string },
): NewApp => ({
  ...{ name: 'Proxmox', entry: 'proxmox', category: 'machines', embed: false },
  ...{ ...found, roleIds: [], groupIds: [], credentials: { token, secret } },
})

const describe = ({ id, line, until, app }: Open): Pairing => ({
  ...{ id, line, app },
  until: until.toISOString(),
})

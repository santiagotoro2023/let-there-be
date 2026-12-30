import type { PortForm, PortProtocol, WebServer } from '@let-there-be/shared'
import { isAddress, isHostName, isPlace, partsOf } from '../wireguard/addresses'

/** A forwarded port, as somebody types it. */
export interface PortDraft {
  name: string
  protocol: PortProtocol
  port: number | null
  host: string
  targetPort: number | null
  access: 'everyone' | 'chosen'
  allowed: string
  isOn: boolean
}

/** What people forward most. The name is a word of its own in every language. */
export const presets = {
  rdp: { name: 'Remote Desktop', protocol: 'both', port: 3389, targetPort: 3389 },
  // The machine with NGINX has its own SSH at 22.
  ssh: { name: 'SSH', protocol: 'tcp', port: 2222, targetPort: 22 },
  minecraft: { name: 'Minecraft', protocol: 'tcp', port: 25_565, targetPort: 25_565 },
} as const satisfies Record<string, Partial<PortDraft>>
export type Preset = keyof typeof presets

/** @param networks Where the machine with NGINX stands: proposed for ports that not everybody may use. */
export const newPort = (networks: readonly string[]): PortDraft => ({
  ...{ name: '', protocol: 'tcp', port: null, host: '', targetPort: null },
  ...{ access: 'everyone', allowed: networks.join('\n'), isOn: true },
})

export const portDraftOf = (form: PortForm, networks: readonly string[]): PortDraft => ({
  ...{ name: form.name, protocol: form.protocol, port: form.port, host: form.target.host },
  ...{ targetPort: form.target.port, isOn: form.isOn },
  access: form.allowed.length > 0 ? 'chosen' : 'everyone',
  allowed: (form.allowed.length > 0 ? form.allowed : networks).join('\n'),
})

const isTaken = (draft: PortDraft, others: readonly PortForm[]) =>
  others.some(
    ({ port, protocol }) =>
      port === draft.port &&
      (protocol === draft.protocol || protocol === 'both' || draft.protocol === 'both'),
  )

/** Sites answer there, and those only speak TCP. */
const sitesPorts = (sites: WebServer['sites']) =>
  new Set(
    sites.flatMap(({ listen }) => listen.map((one) => Number(/(\d+)(?=\s|$)/.exec(one)?.[1]))),
  )

export const portMistakes = (
  draft: PortDraft,
  { others, sites }: { others: readonly PortForm[]; sites: WebServer['sites'] },
) => {
  const host = draft.host.trim()
  return {
    port:
      draft.port === null
        ? undefined
        : isTaken(draft, others)
          ? 'taken'
          : draft.protocol !== 'udp' && sitesPorts(sites).has(draft.port)
            ? 'sites'
            : undefined,
    host: host !== '' && !isAddress(host) && !isHostName(host) ? host : undefined,
    allowed:
      draft.access === 'chosen' ? partsOf(draft.allowed).find((one) => !isPlace(one)) : undefined,
  } as const
}

/** What it says, or nothing while something is missing or wrong. */
export function portFormOf(
  draft: PortDraft,
  about: Parameters<typeof portMistakes>[1],
): PortForm | undefined {
  const { protocol, port, targetPort, isOn } = draft
  const [name, host] = [draft.name.trim(), draft.host.trim()]
  const allowed = draft.access === 'chosen' ? partsOf(draft.allowed) : []
  const isWrong = Object.values(portMistakes(draft, about)).some((one) => one !== undefined)
  if (!name || !host || port === null || targetPort === null || isWrong) return undefined
  if (draft.access === 'chosen' && allowed.length === 0) return undefined
  return { name, protocol, port, target: { host, port: targetPort }, allowed, isOn }
}

/** Ways into a machine or its data, which are tried out by strangers as soon as they are open. */
const doors = new Set([22, 23, 139, 445, 1433, 3306, 3389, 5432, 5900, 5985, 5986, 6379])
export const isDoor = ({ targetPort, access }: Pick<PortDraft, 'targetPort' | 'access'>) =>
  access === 'everyone' && targetPort !== null && doors.has(targetPort)

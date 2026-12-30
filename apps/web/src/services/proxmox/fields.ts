import type { HostField, MachineSetting } from '@let-there-be/shared'

/** Settings as the host writes them, `virtio=BC:24:…,bridge=vmbr0`, and as a form shows them. */

/** What stands in each part. What nobody describes stays as it is, so that nothing gets lost. */
export type Parts = Readonly<Record<string, string>>

const isOn = (value: string) => ['1', 'on', 'yes', 'true'].includes(value.toLowerCase())
export const switchValue = (value: string | undefined, otherwise = '0'): boolean =>
  isOn(value ?? otherwise)

/** `net0` belongs to `net`. A field that is there once has its whole name. */
export function fieldFor(fields: readonly HostField[], key: string): HostField | undefined {
  const exact = fields.find(({ name, many }) => !many && name === key)
  return exact ?? fields.find(({ name, many }) => many && key.replace(/\d+$/, '') === name)
}

export function readParts({ parts = [] }: HostField, value: string): Parts {
  const first = parts.find((part) => part.first)
  const found: Record<string, string> = {}
  for (const piece of value.split(',').filter(Boolean)) {
    const at = piece.indexOf('=')
    const name = piece.slice(0, Math.max(0, at))
    const rest = piece.slice(at + 1)
    if (at < 0) found[first?.name ?? ''] = piece
    // `virtio=BC:24:…` is short for `model=virtio,macaddr=BC:24:…`.
    else if (
      first?.choices?.includes(name) &&
      parts.some((part) => part.name === 'macaddr') &&
      !parts.some((part) => part.name === name)
    ) {
      found[first.name] = name
      found.macaddr = rest
    } else found[name] = rest
  }
  return found
}

/** The part without a name comes first, as the host wants it. Empty ones are left out. */
export function writeParts({ parts = [] }: HostField, values: Parts): string {
  const first = parts.find((part) => part.first)?.name
  const all = Object.entries(values).filter(([, value]) => value !== '')
  const lead = all.filter(([name]) => name === first || name === '')
  const others = all.filter(([name]) => name !== first && name !== '')
  return [...lead.map(([, value]) => value), ...others.map((one) => one.join('='))].join(',')
}

/** What is wrong with it, before the host has to say so. */
export function wrongIn(
  field: HostField,
  value: string,
): 'needed' | 'whole' | 'number' | 'range' | undefined {
  if (value === '') return field.needed ? 'needed' : undefined
  if (field.type === 'parts') {
    const values = readParts(field, value)
    for (const part of field.parts ?? []) {
      const wrong = wrongIn(part, values[part.name] ?? '')
      if (wrong) return wrong
    }
    return undefined
  }
  if (field.type !== 'whole' && field.type !== 'number') return undefined
  if (!(field.type === 'whole' ? /^-?\d+$/ : /^-?\d+(\.\d+)?$/).test(value)) return field.type
  const number = Number(value)
  return number < (field.min ?? -Infinity) || number > (field.max ?? Infinity) ? 'range' : undefined
}

/** The next free one of its kind: `net1` if there is `net0`. */
export function freeKey({ name, many }: HostField, settings: readonly MachineSetting[]): string {
  if (!many) return name
  const taken = new Set(settings.map(({ key }) => key))
  for (let i = 0; ; i += 1) if (!taken.has(`${name}${String(i)}`)) return `${name}${String(i)}`
}

export const settingGroups = ['basics', 'disks', 'network', 'devices', 'start', 'expert'] as const
export type SettingGroup = (typeof settingGroups)[number]
const members: Record<Exclude<SettingGroup, 'expert'>, readonly string[]> = {
  basics: [
    ...['name', 'hostname', 'description', 'tags', 'cores', 'sockets', 'cpulimit', 'cpuunits'],
    ...['cpu', 'memory', 'balloon', 'swap', 'ostype', 'arch'],
  ],
  disks: [
    ...['rootfs', 'mp', 'scsi', 'virtio', 'sata', 'ide', 'unused', 'efidisk0', 'tpmstate0'],
    ...['scsihw', 'virtiofs'],
  ],
  network: [
    ...['net', 'ipconfig', 'nameserver', 'searchdomain', 'ciuser', 'cipassword', 'sshkeys'],
    ...['citype', 'cicustom', 'ciupgrade'],
  ],
  devices: [
    ...['hostpci', 'usb', 'dev', 'serial', 'parallel', 'vga', 'audio0', 'rng0', 'tablet'],
    ...['keyboard', 'watchdog', 'spice_enhancements'],
  ],
  start: [
    ...['onboot', 'startup', 'boot', 'bios', 'machine', 'agent', 'protection', 'autostart'],
    ...['reboot', 'localtime', 'startdate', 'timezone', 'entrypoint', 'env'],
  ],
}
/** Where somebody looks for it. One that is new or rare belongs to the experts. */
export function groupOf(field: string): SettingGroup {
  const found = settingGroups.find((group) => group !== 'expert' && members[group].includes(field))
  return found ?? 'expert'
}
/** The order in a group: as above, then by name. */
export function placeOf(field: string): number {
  const group = groupOf(field)
  if (group === 'expert') return 0
  return members[group].indexOf(field)
}

const disk = /^(?:scsi|virtio|sata|ide|mp|efidisk|tpmstate|unused)\d+$|^rootfs$/
export interface Disk {
  key: string
  storage: string
  /** As the host writes it: `32G`. */
  size: string | undefined
  /** Belongs to nothing at the moment. */
  unused: boolean
  /** Where a container shows it. */
  mount: string | undefined
}
/** Real disks, without discs that lie in a drive. */
export function disksIn(settings: readonly MachineSetting[]): Disk[] {
  return settings.flatMap(({ key, value }) => {
    if (!disk.test(key) || !value || value.includes('media=cdrom')) return []
    const [volume = ''] = value.split(',')
    if (!volume.includes(':')) return []
    const get = (name: string) => new RegExp(`(?:^|,)${name}=([^,]*)`).exec(value)?.[1]
    return [
      {
        ...{ key, storage: volume.slice(0, volume.indexOf(':')), size: get('size') },
        ...{ unused: key.startsWith('unused'), mount: key === 'rootfs' ? '/' : get('mp') },
      },
    ]
  })
}

/** Proxmox keeps keys encoded. Anything that is not stays as it is. */
export function shownValue(key: string, value: string): string {
  if (key !== 'sshkeys') return value
  try {
    return decodeURIComponent(value).trim()
  } catch {
    return value
  }
}

/** `32G` is 32 GiB for Proxmox. */
export const sizeInWords = (size: string): string =>
  size.replace(/^([\d.]+)([KMGT])$/, '$1\u00a0$2iB')

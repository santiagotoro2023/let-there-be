import type { AnyListKind, HostChoiceKind, HostFindKind } from '@let-there-be/shared'

/**
 * Where a form asks for something that is known already: a machine, a role, an empty disk. Then it
 * is chosen, not typed. Everything else is in FieldInput.tsx.
 */
type Only = 'cards' | 'empty' | 'backups'
export interface Pick {
  from:
    | { list: AnyListKind; only?: Only | undefined }
    | { ask: HostChoiceKind }
    | 'machines'
    | 'guests'
    | 'hosts'
    | 'contents'
    | 'severities'
    | 'actions'
    | 'timezones'
  /** What stands between several of them. Without it there is only one. */
  between?: ',' | ' ' | '\n'
}

const several = (from: Pick['from'], between: Pick['between'] = ','): Pick => ({ from, between })
const list = (kind: AnyListKind, only?: Only) => ({ list: kind, only })

/** The same word means the same thing in most forms. */
const usual: Readonly<Record<string, Pick>> = {
  storage: { from: list('storages') },
  pool: { from: list('pools') },
  zone: { from: list('zones') },
  realm: { from: list('realms') },
  ipam: { from: list('address-books') },
  dns: { from: list('name-servers') },
  controller: { from: list('controllers') },
  roles: { from: list('roles') },
  users: several(list('users')),
  groups: several(list('groups')),
  nodes: several('hosts'),
  node: { from: 'hosts' },
  macro: { from: { ask: 'macros' } },
  timezone: { from: 'timezones' },
}
const special: Readonly<Record<string, Pick | undefined>> = {
  'members storage': several(list('storages')),
  'members vms': several('machines'),
  'backup-jobs storage': { from: list('storages', 'backups') },
  'backup-jobs vmid': several('machines'),
  'backup-jobs exclude': several('machines'),
  'replication target': { from: 'hosts' },
  'ha-machines sid': { from: 'guests' },
  'ha-machines group': undefined,
  'ha-rules resources': several(list('ha-machines')),
  'storages content': several('contents'),
  'storages pool': undefined,
  'roles privs': several({ ask: 'privileges' }),
  'routes target': several({ ask: 'targets' }, '\n'),
  'routes match-severity': several('severities'),
  'mail mailto-user': several(list('users'), '\n'),
  'local-mail mailto-user': several(list('users'), '\n'),
  'cards map': several({ ask: 'cards' }, '\n'),
  'usb map': several({ ask: 'usb' }, '\n'),
  'pools-zfs devices': several(list('disks', 'empty')),
  'pools-lvm device': { from: list('disks', 'empty') },
  'pools-thin device': { from: list('disks', 'empty') },
  'directories device': { from: list('disks', 'empty') },
  'network bridge_ports': several(list('network', 'cards'), ' '),
  'network slaves': several(list('network', 'cards'), ' '),
  'network vlan-raw-device': { from: list('network') },
  'rules action': { from: 'actions' },
  'host-rules action': { from: 'actions' },
  'group-rules action': { from: 'actions' },
  'machine-rules action': { from: 'actions' },
  // These are its own name, not that of another one.
  'zones zone': undefined,
  'realms realm': undefined,
  'address-books ipam': undefined,
  'name-servers dns': undefined,
  'controllers controller': undefined,
}

export function pickFor(kind: AnyListKind, name: string): Pick | undefined {
  const key = `${kind} ${name}`
  return key in special ? special[key] : usual[name]
}

/** What the host can look for, and which other field says where. */
export interface Find {
  kind: HostFindKind
  from?: string
}
const finds: Readonly<Record<string, Find>> = {
  'nfs export': { kind: 'nfs', from: 'server' },
  'cifs share': { kind: 'cifs', from: 'server' },
  'iscsi target': { kind: 'iscsi', from: 'portal' },
  'iscsidirect target': { kind: 'iscsi', from: 'portal' },
  'nvmeof subsysnqn': { kind: 'nvmeof', from: 'portals' },
  'lvm vgname': { kind: 'lvm' },
  'lvmthin vgname': { kind: 'lvm' },
  'lvmthin thinpool': { kind: 'lvmthin', from: 'vgname' },
  'zfspool pool': { kind: 'zfs' },
}
export const findFor = (kind: AnyListKind, type: string, name: string): Find | undefined =>
  kind === 'storages' ? finds[`${type} ${name}`] : undefined

/** Lines are kept apart by lines only: what stands in one can have commas of its own. */
export const readPicked = (value: string, between: Pick['between']): string[] =>
  value
    .split(between === '\n' ? '\n' : /[\s,;]+/)
    .map((one) => one.trim())
    .filter(Boolean)

/** The host writes the parts of a device in an order of its own. */
export const isSamePick = (one: string, other: string): boolean => {
  const parts = (text: string) => text.split(',').sort().join(',')
  return one === other || parts(one) === parts(other)
}

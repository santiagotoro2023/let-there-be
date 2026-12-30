import type { AnyListKind, HostEntry, HostField, HostListKind } from '@let-there-be/shared'

/** How the lists of a host are shown. What is in them, the host says itself. */

export const listGroups = [
  ['host', ['network', 'dns', 'time', 'names', 'node', 'services', 'updates', 'certificates']],
  ['storage', ['storages', 'disks', 'directories', 'pools-zfs', 'pools-lvm', 'pools-thin']],
  ['safety', ['backup-jobs', 'replication', 'ha-machines', 'ha-rules']],
  ['access', ['users', 'groups', 'roles', 'rights', 'pools', 'realms', 'realm-sync', 'factors']],
  [
    'firewall',
    ['firewall', 'rules', 'rule-groups', 'address-sets', 'aliases', 'host-firewall', 'host-rules'],
  ],
  ['messages', ['routes', 'mail', 'local-mail', 'gotify', 'webhooks', 'metrics']],
  ['nets', ['zones', 'nets', 'controllers', 'address-books', 'name-servers']],
  ['devices', ['cards', 'usb', 'folders', 'processors']],
  ['cluster', ['general', 'acme', 'acme-plugins', 'subscription']],
] as const satisfies readonly (readonly [string, readonly HostListKind[]])[]

/** Lists that belong to one entry of another list. */
export const within: Partial<Record<AnyListKind, AnyListKind>> = {
  ...{ users: 'keys', pools: 'members', nets: 'subnets' },
  ...{ 'rule-groups': 'group-rules', 'address-sets': 'set-addresses' },
  'machine-sets': 'machine-addresses',
}
export const listKinds: readonly HostListKind[] = [
  ...listGroups.flatMap(([, kinds]): readonly HostListKind[] => kinds),
  ...(['keys', 'members', 'subnets', 'group-rules', 'set-addresses'] as const),
]
export const above = (kind: HostListKind): HostListKind | undefined =>
  (Object.entries(within) as [HostListKind, AnyListKind][]).find(([, inner]) => inner === kind)?.[0]

const nodeKinds: readonly HostListKind[] = [
  ...(['network', 'dns', 'time', 'names', 'node', 'services', 'updates'] as const),
  ...(['certificates', 'subscription', 'disks', 'pools-zfs', 'pools-lvm'] as const),
  ...(['pools-thin', 'directories', 'host-firewall', 'host-rules'] as const),
]
/** Each host has its own. */
export const isOfNode = (kind: HostListKind): boolean => nodeKinds.includes(kind)

/** There is only one of these, and it consists of settings. */
export const isSingle = (kind: HostListKind): boolean =>
  [
    ...['dns', 'time', 'names', 'node', 'subscription', 'general', 'firewall', 'host-firewall'],
  ].includes(kind)

export const isRules = (kind: AnyListKind): boolean =>
  ['rules', 'host-rules', 'group-rules', 'machine-rules'].includes(kind)

const rule = ['type', 'action', 'macro', 'source', 'dest', 'proto', 'dport', 'enable', 'comment']
/** What a list shows of each entry. The first is its name. */
const columns: Partial<Record<AnyListKind, readonly string[]>> = {
  network: ['iface', 'type', 'active', 'cidr', 'gateway', 'bridge_ports', 'comments'],
  services: ['service', 'desc', 'state'],
  updates: ['Package', 'OldVersion', 'Version', 'Title'],
  certificates: ['filename', 'subject', 'issuer', 'notafter'],
  disks: ['devpath', 'model', 'size', 'used', 'health', 'wearout'],
  'pools-zfs': ['name', 'size', 'free', 'health'],
  'pools-lvm': ['name', 'size', 'free'],
  'pools-thin': ['lv', 'vg', 'lv_size', 'used'],
  directories: ['path', 'device', 'type'],
  storages: ['storage', 'type', 'content', 'disable'],
  members: ['id', 'name', 'type', 'status'],
  'backup-jobs': ['schedule', 'storage', 'next-run', 'enabled', 'comment', 'id'],
  replication: ['id', 'target', 'schedule', 'disable', 'comment'],
  'ha-machines': ['sid', 'state', 'group', 'comment'],
  'ha-rules': ['rule', 'type', 'resources', 'nodes', 'comment'],
  users: ['userid', 'firstname', 'lastname', 'email', 'enable', 'expire', 'comment'],
  keys: ['tokenid', 'privsep', 'expire', 'comment'],
  groups: ['groupid', 'users', 'comment'],
  roles: ['roleid', 'privs'],
  rights: ['path', 'ugid', 'roleid', 'propagate'],
  realms: ['realm', 'type', 'comment'],
  'realm-sync': ['id', 'realm', 'schedule', 'enabled', 'comment'],
  factors: ['userid', 'entries', 'totp-locked'],
  rules: rule,
  'host-rules': rule,
  'group-rules': rule,
  'machine-rules': rule,
  'machine-sets': ['name', 'comment'],
  'machine-addresses': ['cidr', 'nomatch', 'comment'],
  'machine-aliases': ['name', 'cidr', 'comment'],
  'rule-groups': ['group', 'comment'],
  'address-sets': ['name', 'comment'],
  'set-addresses': ['cidr', 'nomatch', 'comment'],
  aliases: ['name', 'cidr', 'comment'],
  metrics: ['id', 'type', 'server', 'port', 'disable'],
  mail: ['name', 'server', 'from-address', 'mailto', 'disable', 'comment'],
  'local-mail': ['name', 'mailto-user', 'mailto', 'disable', 'comment'],
  gotify: ['name', 'server', 'disable', 'comment'],
  webhooks: ['name', 'method', 'url', 'disable', 'comment'],
  routes: ['name', 'target', 'match-severity', 'disable', 'comment'],
  zones: ['zone', 'type', 'state'],
  nets: ['vnet', 'zone', 'alias', 'tag', 'state'],
  subnets: ['subnet', 'gateway', 'snat', 'state'],
  controllers: ['controller', 'type', 'state'],
  'address-books': ['ipam', 'type'],
  'name-servers': ['dns', 'type'],
  cards: ['id', 'map', 'description'],
  usb: ['id', 'map', 'description'],
  folders: ['id', 'map', 'description'],
  processors: ['cputype', 'reported-model', 'flags'],
  acme: ['name'],
  'acme-plugins': ['plugin', 'type', 'api'],
}
/** Without those that nobody has filled in. */
export function columnsOf(kind: AnyListKind, entries: readonly HostEntry[]): string[] {
  const [first = 'id', ...rest] = columns[kind] ?? ['id', 'comment']
  return [first, ...rest.filter((name) => entries.some(({ values }) => values[name]))]
}

/** What most people fill in, besides what the host insists on. The rest waits below. */
const front: Partial<Record<AnyListKind, readonly string[]>> = {
  network: ['cidr', 'gateway', 'bridge_ports', 'bridge_vlan_aware', 'autostart', 'comments'],
  storages: [
    ...['path', 'server', 'export', 'share', 'username', 'password', 'datastore', 'pool'],
    ...['vgname', 'thinpool', 'target', 'portal', 'fingerprint', 'content', 'prune-backups'],
  ],
  members: ['vms', 'storage'],
  'backup-jobs': [
    ...['schedule', 'storage', 'all', 'vmid', 'exclude', 'mode', 'prune-backups', 'comment'],
    'enabled',
  ],
  replication: ['schedule', 'comment'],
  'ha-machines': ['state', 'max_restart', 'comment'],
  'ha-rules': ['nodes', 'resources', 'affinity', 'comment'],
  users: ['password', 'firstname', 'lastname', 'email', 'groups', 'enable', 'expire', 'comment'],
  keys: ['privsep', 'expire', 'comment'],
  groups: ['comment'],
  roles: ['privs'],
  pools: ['comment'],
  rights: ['users', 'groups', 'propagate'],
  realms: [
    ...['server1', 'server2', 'base_dn', 'user_attr', 'domain', 'issuer-url', 'client-id'],
    ...['client-key', 'default', 'comment'],
  ],
  rules: ['macro', 'source', 'dest', 'proto', 'dport', 'enable', 'comment'],
  'host-rules': ['macro', 'source', 'dest', 'proto', 'dport', 'enable', 'comment'],
  'group-rules': ['macro', 'source', 'dest', 'proto', 'dport', 'enable', 'comment'],
  'machine-rules': ['macro', 'source', 'dest', 'proto', 'dport', 'enable', 'comment'],
  firewall: ['enable', 'policy_in', 'policy_out', 'policy_forward'],
  'machine-firewall': ['policy_in', 'policy_out', 'log_level_in', 'log_level_out', 'macfilter'],
  metrics: ['token', 'bucket', 'organization', 'path', 'disable'],
  mail: ['mailto', 'mailto-user', 'port', 'mode', 'username', 'password', 'comment'],
  'local-mail': ['mailto-user', 'mailto', 'comment'],
  webhooks: ['body', 'header', 'comment'],
  routes: ['target', 'match-severity', 'match-field', 'match-calendar', 'comment'],
  zones: ['bridge', 'tag', 'peers', 'controller', 'vrf-vxlan', 'mtu', 'dhcp', 'ipam'],
  nets: ['alias', 'tag'],
  subnets: ['gateway', 'snat', 'dhcp-range'],
  processors: ['reported-model', 'flags'],
  acme: ['name', 'directory'],
  'acme-plugins': ['api', 'data'],
  'pools-zfs': ['compression', 'add_storage'],
  'pools-lvm': ['add_storage'],
  'pools-thin': ['add_storage'],
  directories: ['filesystem', 'add_storage'],
}
/** In the order in which somebody thinks of them. `rest`: what few people need. */
export function sortFields(
  kind: AnyListKind,
  fields: readonly HostField[],
  values: Readonly<Record<string, string>>,
  named: string | null = null,
): { first: HostField[]; rest: HostField[] } {
  const wanted = front[kind] ?? ['comment', 'description']
  // One that is only for some types waits until the type is known.
  const known = fields.filter(({ types }) => !types || types.includes(values.type ?? ''))
  // First its name, then what everything else depends on. Of a rule that is the direction.
  const place = ({ name, needed }: HostField) =>
    name === named
      ? -4
      : name === 'type' && needed
        ? isRules(kind)
          ? -3
          : -1
        : needed
          ? -2
          : wanted.indexOf(name)
  // Proxmox decides by itself where it hangs in what comes over the network.
  const isMounted = ['nfs', 'cifs', 'cephfs'].includes(values.type ?? '')
  const isFirst = ({ name, needed }: HostField) =>
    needed || (wanted.includes(name) && !(isMounted && name === 'path')) || Boolean(values[name])
  return {
    first: known.filter(isFirst).sort((one, two) => {
      const [a, b] = [place(one), place(two)]
      // Those that are only here because they are set come last.
      return (a === -1 && !one.needed ? 99 : a) - (b === -1 && !two.needed ? 99 : b)
    }),
    rest: known.filter((field) => !isFirst(field)),
  }
}

const policies = { policy_in: 'DROP', policy_out: 'ACCEPT' }
/** What Proxmox does while nobody has said anything, where its description leaves that out. */
const standards: Partial<Record<AnyListKind, Readonly<Record<string, string>>>> = {
  firewall: policies,
  'machine-firewall': policies,
}
export const standardOf = (kind: AnyListKind, { name, otherwise }: HostField) =>
  otherwise ?? standards[kind]?.[name]

/** Settings in the order in which somebody thinks of them: what is set, what matters, the rest. */
export function sortSettings(
  kind: AnyListKind,
  fields: readonly HostField[],
  values: Readonly<Record<string, string>>,
): HostField[] {
  const wanted = front[kind] ?? []
  const place = ({ name }: HostField) =>
    values[name] ? -1 : wanted.includes(name) ? wanted.indexOf(name) : wanted.length
  return [...fields].sort((one, two) => place(one) - place(two))
}

/** Fields that say nothing for what somebody has chosen so far. */
export function isIdle(
  kind: AnyListKind,
  name: string,
  values: Readonly<Record<string, string>>,
): boolean {
  const { type = '', all = '' } = values
  if (kind === 'backup-jobs') {
    const isAll = ['1', 'true', 'on', 'yes'].includes(all)
    return isAll ? ['vmid', 'pool'].includes(name) : name === 'exclude'
  }
  if (kind === 'network' && type !== '') {
    if (name.startsWith('bridge_')) return type !== 'bridge'
    if (name.startsWith('bond') || name === 'slaves') return !['bond', 'OVSBond'].includes(type)
    if (name.startsWith('vlan-')) return type !== 'vlan'
    if (name.startsWith('ovs_')) return !type.startsWith('OVS')
  }
  return false
}
/** The same thing in an older way. Whoever has it set still sees it. */
const older: Partial<Record<AnyListKind, readonly string[]>> = {
  network: ['address', 'netmask', 'address6', 'netmask6'],
  'backup-jobs': ['starttime', 'dow', 'mailto', 'mailnotification', 'remove', 'quiet'],
  general: ['migration_unsecure', 'max_workers'],
}
export const isOlder = (kind: AnyListKind, name: string): boolean =>
  older[kind]?.includes(name) ?? false

/** What is filled in already when something new is made, because it is right for most people. */
export const startWith: Partial<Record<AnyListKind, Readonly<Record<string, string>>>> = {
  'backup-jobs': { schedule: '02:00', all: '1', mode: 'snapshot', enabled: '1' },
  'realm-sync': { schedule: '02:00', enabled: '1' },
  replication: { type: 'local', schedule: '*:00' },
  users: { enable: '1' },
  keys: { privsep: '1' },
  network: { type: 'bridge', autostart: '1' },
  rules: { type: 'in', action: 'ACCEPT', enable: '1' },
  'host-rules': { type: 'in', action: 'ACCEPT', enable: '1' },
  'group-rules': { type: 'in', action: 'ACCEPT', enable: '1' },
  'machine-rules': { type: 'in', action: 'ACCEPT', enable: '1' },
  subnets: { type: 'subnet' },
  'pools-zfs': { raidlevel: 'single', add_storage: '1' },
  'pools-lvm': { add_storage: '1' },
  'pools-thin': { add_storage: '1' },
  directories: { filesystem: 'ext4', add_storage: '1' },
}
/** The host says number, and means yes or no. */
export const asSwitch = (field: HostField): HostField =>
  field.name === 'enable' && field.type === 'whole' ? { ...field, type: 'switch' } : field
/** Proxmox does without, but then puts it somewhere that nobody expects. */
export const isMissed = (kind: AnyListKind, name: string): boolean =>
  kind === 'backup-jobs' && name === 'storage'
/** Only for what the host finds by itself. Nobody can make one. */
export const isFound = (kind: AnyListKind, type: string): boolean =>
  kind === 'network' && ['eth', 'alias', 'fabric', 'vnet', 'unknown'].includes(type)

const bytes = ['size', 'free', 'lv_size', 'metadata_size', 'metadata_used', 'alloc']
const moments = ['notafter', 'notbefore', 'expire', 'next-run', 'ctime']
const switches = [
  ...['active', 'autostart', 'enable', 'enabled', 'disable', 'propagate', 'privsep', 'nomatch'],
  ...['snat', 'totp-locked'],
]
/** What kind of value it is, where the host only says that it is a number. */
export function meaningOf(
  kind: AnyListKind,
  name: string,
): 'bytes' | 'moment' | 'switch' | undefined {
  if (bytes.includes(name) || (kind === 'pools-thin' && name === 'used')) return 'bytes'
  if (moments.includes(name)) return 'moment'
  return switches.includes(name) ? 'switch' : undefined
}

/** What has changed in a form. An emptied one goes back to what it is by itself. */
export function changesIn(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
): { set: Record<string, string>; unset: string[] } {
  const changed = Object.entries(after).filter(([name, value]) => value !== (before[name] ?? ''))
  return {
    set: Object.fromEntries(changed.filter(([, value]) => value !== '')),
    unset: changed.filter(([, value]) => value === '').map(([name]) => name),
  }
}

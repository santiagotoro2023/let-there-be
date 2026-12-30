import type { AnyListKind, HostField } from '@let-there-be/shared'
import { useTranslation } from 'react-i18next'
import { switchValue } from './fields'
import { meaningOf } from './lists'
import { useMachineWords } from './machines'
import { readSchedule, weekdays } from './schedule'

/** Those that have a name of ours. The others have the one that Proxmox gives them. */
const named = [
  ...(['Package', 'OldVersion', 'Version', 'Title', 'action', 'active', 'add_storage'] as const),
  ...([
    'alias',
    'all',
    'autostart',
    'bridge_ports',
    'bridge_vlan_aware',
    'cidr',
    'comment',
  ] as const),
  ...(['comments', 'compress', 'content', 'data', 'desc', 'description', 'dest'] as const),
  ...(['device', 'devpath', 'disable', 'dns1', 'dns2', 'dns3', 'dport'] as const),
  ...(['email', 'enable', 'enabled', 'entries', 'expire', 'filename', 'firstname'] as const),
  ...(['free', 'from-address', 'gateway', 'group', 'groupid', 'groups', 'health'] as const),
  ...(['id', 'iface', 'issuer', 'key', 'keyboard', 'lastname', 'lv'] as const),
  ...(['lv_size', 'macro', 'mailto', 'mailto-user', 'map', 'match-severity', 'message'] as const),
  ...(['method', 'mode', 'model', 'name', 'next-run', 'node', 'nodes'] as const),
  ...(['nomatch', 'notafter', 'password', 'path', 'policy_in', 'policy_out', 'pool'] as const),
  ...(['poolid', 'port', 'privs', 'privsep', 'propagate', 'proto', 'prune-backups'] as const),
  ...(['realm', 'regenerate', 'resources', 'roleid', 'roles', 'schedule', 'search'] as const),
  ...(['server', 'service', 'sid', 'size', 'snat', 'source', 'sport'] as const),
  ...(['state', 'status', 'storage', 'subject', 'tag', 'target', 'timezone'] as const),
  ...(['token', 'tokenid', 'type', 'ugid', 'url', 'used', 'userid'] as const),
  ...(['username', 'users', 'vg', 'vmid', 'vms', 'vnet', 'wearout'] as const),
  ...(['zone', 'mac_prefix', 'bwlimit', 'consent-text', 'console', 'crs', 'email_from'] as const),
  ...(['fencing', 'ha', 'http_proxy', 'language', 'location', 'max_workers', 'migration'] as const),
  ...([
    'next-id',
    'notify',
    'registered-tags',
    'replication',
    'tag-style',
    'token-policy',
    'u2f',
  ] as const),
  ...([
    'user-tag-access',
    'webauthn',
    'acme',
    'acmedomain',
    'ballooning-target',
    'startall-onboot-delay',
    'wakeonlan',
  ] as const),
  ...([
    'ebtables',
    'log_ratelimit',
    'policy_forward',
    'log_level_in',
    'log_level_out',
    'log_level_forward',
    'log_nf_conntrack',
  ] as const),
  ...([
    'ndp',
    'nf_conntrack_allow_invalid',
    'nf_conntrack_helpers',
    'nf_conntrack_max',
    'nf_conntrack_tcp_timeout_established',
    'nf_conntrack_tcp_timeout_syn_recv',
    'nftables',
    'macfilter',
    'totp-locked',
    'ipfilter',
    'radv',
    'dhcp',
  ] as const),
  ...([
    'nosmurfs',
    'protection_synflood',
    'protection_synflood_burst',
    'protection_synflood_rate',
    'smurf_log_level',
    'tcp_flags_log_level',
    'tcpflags',
  ] as const),
  ...(['export', 'share', 'datastore', 'vgname', 'thinpool', 'portal', 'fingerprint'] as const),
  ...([
    'namespace',
    'encryption-key',
    'is_mountpoint',
    'shared',
    'smbversion',
    'preallocation',
    'format',
  ] as const),
  ...([
    'options',
    'subdir',
    'monhost',
    'max-protected-backups',
    'create-base-path',
    'create-subdirs',
    'saferemove',
  ] as const),
  ...([
    'sparse',
    'blocksize',
    'krbd',
    'content-dirs',
    'tagged_only',
    'portals',
    'server1',
  ] as const),
  ...(['server2', 'base_dn', 'user_attr', 'bind_dn', 'domain', 'issuer-url', 'client-id'] as const),
  ...([
    'client-key',
    'default',
    'autocreate',
    'scopes',
    'username-claim',
    'verify',
    'secure',
  ] as const),
  ...([
    'case-sensitive',
    'filter',
    'group_dn',
    'group_filter',
    'tfa',
    'sync-defaults-options',
    'scope',
  ] as const),
  ...([
    'remove-vanished',
    'enable-new',
    'bucket',
    'organization',
    'influxdbproto',
    'timeout',
    'verify-certificate',
  ] as const),
  ...([
    'mtu',
    'max_restart',
    'max_relocate',
    'failback',
    'auto-rebalance',
    'affinity',
    'strict',
  ] as const),
  ...([
    'rule',
    'exclude',
    'exclude-path',
    'notes-template',
    'protected',
    'repeat-missed',
    'notification-mode',
  ] as const),
  ...(['zstd', 'stdexcludes', 'fleecing', 'performance', 'rate', 'remove_job', 'body'] as const),
  ...([
    'header',
    'secret',
    'author',
    'match-field',
    'match-calendar',
    'invert-match',
    'peers',
  ] as const),
  ...(['vrf-vxlan', 'dhcp', 'dhcp-range', 'bridge', 'controller', 'dns', 'dnszone'] as const),
  ...(['ipam', 'subnet', 'isolate-ports', 'vlanaware', 'asn', 'ttl', 'reported-model'] as const),
  ...(['flags', 'cputype', 'hidden', 'directory', 'contact', 'plugin', 'api'] as const),
  ...([
    'validation-delay',
    'compression',
    'filesystem',
    'raidlevel',
    'devices',
    'ashift',
    'slaves',
  ] as const),
  ...([
    'bond_mode',
    'bond-primary',
    'vlan-id',
    'vlan-raw-device',
    'cidr6',
    'gateway6',
    'bridge_vids',
  ] as const),
  ...([
    'ip-forward',
    'live-migration-capable',
    'mdev',
    'allow-move',
    'log',
    'icmp-type',
    'uuid',
  ] as const),
  ...(['serial'] as const),
] as const

/** Words of Proxmox that say too little by themselves. */
const words = {
  type: [
    ...(['dir', 'nfs', 'cifs', 'pbs', 'lvm', 'lvmthin', 'zfspool', 'zfs', 'iscsi'] as const),
    ...(['iscsidirect', 'cephfs', 'rbd', 'btrfs', 'esxi', 'nvmeof'] as const),
    ...([
      'bridge',
      'bond',
      'eth',
      'vlan',
      'OVSBridge',
      'OVSBond',
      'OVSPort',
      'OVSIntPort',
    ] as const),
    ...(['in', 'out', 'forward', 'group', 'ad', 'ldap', 'openid', 'pam', 'pve'] as const),
    ...(['simple', 'qinq', 'vxlan', 'evpn', 'qemu', 'lxc', 'dns', 'standalone'] as const),
    ...(['node-affinity', 'resource-affinity', 'influxdb', 'graphite', 'opentelemetry'] as const),
  ],
  content: ['images', 'rootdir', 'iso', 'vztmpl', 'import', 'backup', 'snippets'],
  action: ['ACCEPT', 'DROP', 'REJECT'],
  mode: ['snapshot', 'suspend', 'stop', 'insecure', 'starttls', 'tls', 'all', 'any'],
  raidlevel: ['single', 'mirror', 'raid10', 'raidz', 'raidz2', 'raidz3'],
  'match-severity': ['info', 'notice', 'warning', 'error', 'unknown'],
  state: ['running', 'dead', 'exited', 'started', 'stopped', 'disabled', 'ignored'],
} as const
const isOf = <One extends string>(all: readonly One[], value: string): value is One =>
  (all as readonly string[]).includes(value)

export function useEntryWords() {
  const { t } = useTranslation()
  const { locale, size } = useMachineWords()
  /** Of a field, or of a value that a list shows. */
  const titleOf = (name: string, otherwise = name): string => {
    // `acmedomain0` is the first of several.
    const find = (word: string) => named.find((one) => one === word)
    const own = find(name) ?? find(name.replace(/\d$/, ''))
    return own ? t(`entries.fields.${own}`) : otherwise
  }
  /** One value of a field: `dir` is "Folder". What has no word of ours stays as it is. */
  const wordOf = (name: string, value: string): string => {
    if (name === 'type' && isOf(words.type, value)) return t(`entries.words.type.${value}`)
    if (name === 'content' && isOf(words.content, value)) return t(`hosts.contents.${value}`)
    if ((name === 'action' || name.startsWith('policy_')) && isOf(words.action, value)) {
      return t(`entries.words.action.${value}`)
    }
    if (name === 'mode' && isOf(words.mode, value)) return t(`entries.words.mode.${value}`)
    if (name === 'raidlevel' && isOf(words.raidlevel, value)) {
      return t(`entries.words.raidlevel.${value}`)
    }
    if (name === 'match-severity' && isOf(words['match-severity'], value)) {
      return t(`entries.words.severity.${value}`)
    }
    if (name === 'state' && isOf(words.state, value)) return t(`entries.words.state.${value}`)
    return value
  }
  /** `sat 03:00` is "Every week, Saturday, 03:00". */
  const whenWords = (value: string): string => {
    const schedule = readSchedule(value)
    if (schedule.how === 'own') return value
    const day =
      schedule.how === 'weekly' &&
      new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
        // The first of January 2024 was a Monday.
        Date.UTC(2024, 0, 1 + weekdays.indexOf(schedule.day)),
      )
    const parts = [t(`entries.picks.how.${schedule.how}`), day, 'time' in schedule && schedule.time]
    return parts.filter(Boolean).join(', ')
  }
  const moment = (seconds: number) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      seconds * 1000,
    )
  return {
    titleOf,
    wordOf,
    kindName: (kind: AnyListKind) => t(`entries.kinds.${kind}.one`),
    fieldTitle: ({ name, title }: Pick<HostField, 'name' | 'title'>) => titleOf(name, title),
    /** A value as people read it. */
    say: (kind: AnyListKind, name: string, value: string | undefined): string => {
      if (value === undefined || value === '') return ''
      if (name === 'schedule') return whenWords(value)
      // `/OU=PVE Cluster Node/O=Proxmox Virtual Environment/CN=pve1.home`: the last name is the name.
      if (kind === 'certificates' && value.startsWith('/')) {
        return /\/CN=([^/]+)/.exec(value)?.[1] ?? value
      }
      const meaning = meaningOf(kind, name)
      if (meaning === 'switch') return t(switchValue(value) ? 'machines.on' : 'machines.off')
      const number = Number(value)
      if (!meaning || Number.isNaN(number)) {
        // Devices have commas of their own in what is one value.
        if (value.includes('=')) return value.replaceAll('\n', ', ')
        return value
          .split(/[,\n]/)
          .map((one) => wordOf(name, one.trim()))
          .join(', ')
      }
      if (meaning === 'bytes') return size(number)
      return number === 0 ? t('entries.never') : moment(number)
    },
  }
}

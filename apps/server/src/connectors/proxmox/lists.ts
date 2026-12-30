import type { AnyListKind, HostDeed, HostEntry, HostField, HostList } from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import type { Listener } from '../contract.ts'
import { ask, askWhole, begin, followTask, nothing, path, quiet, upid, type Call } from './api.ts'
import { readHosts, type Context, type Place as Found } from './machines.ts'
import { callsOf, fieldsOf, type Calls } from './schema.ts'

/**
 * Everything a host keeps besides machines: network, users, backup jobs, firewall and so on. Proxmox
 * builds all of it the same way: a path answers with a list, takes new entries, and has one path
 * more for each entry. So this says only where each list is, and the host's own description says
 * what an entry consists of.
 */
interface Place {
  /** As the host's description writes it, with `{node}`, `{in}` and `{machine}`. */
  path: string
  /** Of one entry. Without: there is only one thing. */
  entry?: string
  /** The value that names an entry, if it is not called as in the path. */
  key?: string
  /** What changes it, where and with which right. */
  right: readonly [place: string, right: string]
  /** For reading. */
  values?: Readonly<Record<string, string | number>>
  /** Nobody makes, changes or deletes one like the others. */
  fixed?: true
  /** What is left out of a change is gone, so everything is said each time. */
  whole?: true
  /** No key can change it, whatever rights it has. */
  rootOnly?: true
  /** What tells the host to do what it has written down. */
  apply?: string
}

const node = '/nodes/{node}'
const modify = ['/', 'Sys.Modify'] as const
const onNode = [node, 'Sys.Modify'] as const
const mapping = (kind: string) => [`/mapping/${kind}`, 'Mapping.Modify'] as const
const notify = (type: string): Place => ({
  path: `/cluster/notifications/endpoints/${type}`,
  entry: `/cluster/notifications/endpoints/${type}/{name}`,
  right: mapping('notifications'),
})
const sdn = (what: string, one: string): Place => ({
  path: `/cluster/sdn/${what}`,
  entry: `/cluster/sdn/${what}/{${one}}`,
  right: ['/sdn', 'SDN.Allocate'],
  values: { pending: 1 },
  apply: '/cluster/sdn',
})

/** One of the two kinds of machines, with its number. */
const guard = `${node}/{type}/{machine}/firewall`
const onMachine = ['/vms/{machine}', 'VM.Config.Network'] as const

const places: Readonly<Record<AnyListKind, Place>> = {
  'machine-firewall': { path: `${guard}/options`, right: onMachine },
  'machine-rules': {
    ...{ path: `${guard}/rules`, entry: `${guard}/rules/{pos}`, right: onMachine },
  },
  'machine-sets': {
    ...{ path: `${guard}/ipset`, entry: `${guard}/ipset/{name}`, right: onMachine },
  },
  'machine-addresses': {
    ...{ path: `${guard}/ipset/{in}`, entry: `${guard}/ipset/{in}/{cidr}`, right: onMachine },
  },
  'machine-aliases': {
    ...{ path: `${guard}/aliases`, entry: `${guard}/aliases/{name}`, right: onMachine },
  },
  network: {
    ...{ path: `${node}/network`, entry: `${node}/network/{iface}`, right: onNode },
    apply: `${node}/network`,
  },
  dns: { path: `${node}/dns`, right: onNode, whole: true },
  time: { path: `${node}/time`, right: onNode },
  names: { path: `${node}/hosts`, right: onNode },
  node: { path: `${node}/config`, right: modify },
  services: {
    ...{ path: `${node}/services`, entry: `${node}/services/{service}`, right: onNode },
    fixed: true,
  },
  updates: {
    ...{ path: `${node}/apt/update`, entry: `${node}/apt/update/{Package}`, right: onNode },
    fixed: true,
  },
  certificates: {
    ...{ path: `${node}/certificates/info`, entry: `${node}/certificates/info/{filename}` },
    ...{ right: onNode, fixed: true },
  },
  subscription: { path: `${node}/subscription`, right: onNode },
  disks: {
    ...{ path: `${node}/disks/list`, entry: `${node}/disks/list/{devpath}`, right: onNode },
    fixed: true,
  },
  'pools-zfs': {
    path: `${node}/disks/zfs`,
    entry: `${node}/disks/zfs/{name}`,
    right: onNode,
  },
  'pools-lvm': { path: `${node}/disks/lvm`, entry: `${node}/disks/lvm/{name}`, right: onNode },
  'pools-thin': {
    ...{ path: `${node}/disks/lvmthin`, entry: `${node}/disks/lvmthin/{name}`, key: 'lv' },
    right: onNode,
  },
  directories: {
    ...{ path: `${node}/disks/directory`, entry: `${node}/disks/directory/{name}` },
    ...{ key: 'path', right: onNode },
  },
  'host-firewall': { path: `${node}/firewall/options`, right: onNode },
  'host-rules': {
    path: `${node}/firewall/rules`,
    entry: `${node}/firewall/rules/{pos}`,
    right: onNode,
  },
  general: { path: '/cluster/options', right: modify },
  storages: {
    path: '/storage',
    entry: '/storage/{storage}',
    right: ['/storage', 'Datastore.Allocate'],
  },
  pools: { path: '/pools', entry: '/pools/{poolid}', right: ['/pool', 'Pool.Allocate'] },
  // Who belongs to it is a part of the pool itself, and changed with it.
  members: { path: '/pools/{in}', right: ['/pool/{in}', 'Pool.Allocate'] },
  'backup-jobs': { path: '/cluster/backup', entry: '/cluster/backup/{id}', right: modify },
  replication: {
    path: '/cluster/replication',
    entry: '/cluster/replication/{id}',
    right: ['/', 'VM.Replicate'],
  },
  cards: {
    path: '/cluster/mapping/pci',
    entry: '/cluster/mapping/pci/{id}',
    right: mapping('pci'),
  },
  usb: { path: '/cluster/mapping/usb', entry: '/cluster/mapping/usb/{id}', right: mapping('usb') },
  folders: {
    path: '/cluster/mapping/dir',
    entry: '/cluster/mapping/dir/{id}',
    right: mapping('dir'),
  },
  processors: {
    path: '/cluster/qemu/custom-cpu-models',
    entry: '/cluster/qemu/custom-cpu-models/{cputype}',
    right: modify,
  },
  metrics: {
    path: '/cluster/metrics/server',
    entry: '/cluster/metrics/server/{id}',
    right: modify,
  },
  mail: notify('smtp'),
  'local-mail': notify('sendmail'),
  gotify: notify('gotify'),
  webhooks: notify('webhook'),
  routes: {
    path: '/cluster/notifications/matchers',
    entry: '/cluster/notifications/matchers/{name}',
    right: mapping('notifications'),
  },
  users: {
    path: '/access/users',
    entry: '/access/users/{userid}',
    right: ['/access/groups', 'User.Modify'],
  },
  keys: {
    path: '/access/users/{in}/token',
    entry: '/access/users/{in}/token/{tokenid}',
    right: ['/access/groups', 'User.Modify'],
  },
  groups: {
    path: '/access/groups',
    entry: '/access/groups/{groupid}',
    right: ['/access/groups', 'Group.Allocate'],
  },
  roles: {
    path: '/access/roles',
    entry: '/access/roles/{roleid}',
    right: ['/access', 'Sys.Modify'],
  },
  rights: { path: '/access/acl', right: ['/', 'Permissions.Modify'] },
  realms: {
    path: '/access/domains',
    entry: '/access/domains/{realm}',
    right: ['/access/realm', 'Realm.Allocate'],
  },
  'realm-sync': {
    path: '/cluster/jobs/realm-sync',
    entry: '/cluster/jobs/realm-sync/{id}',
    right: ['/access/realm', 'Realm.Allocate'],
  },
  factors: {
    ...{ path: '/access/tfa', entry: '/access/tfa/{userid}', fixed: true },
    right: ['/access/groups', 'User.Modify'],
  },
  firewall: { path: '/cluster/firewall/options', right: modify },
  rules: {
    path: '/cluster/firewall/rules',
    entry: '/cluster/firewall/rules/{pos}',
    right: modify,
  },
  'rule-groups': {
    path: '/cluster/firewall/groups',
    entry: '/cluster/firewall/groups/{group}',
    right: modify,
  },
  'group-rules': {
    path: '/cluster/firewall/groups/{in}',
    entry: '/cluster/firewall/groups/{in}/{pos}',
    right: modify,
  },
  'address-sets': {
    path: '/cluster/firewall/ipset',
    entry: '/cluster/firewall/ipset/{name}',
    right: modify,
  },
  'set-addresses': {
    path: '/cluster/firewall/ipset/{in}',
    entry: '/cluster/firewall/ipset/{in}/{cidr}',
    right: modify,
  },
  aliases: {
    path: '/cluster/firewall/aliases',
    entry: '/cluster/firewall/aliases/{name}',
    right: modify,
  },
  'ha-machines': {
    path: '/cluster/ha/resources',
    entry: '/cluster/ha/resources/{sid}',
    right: ['/', 'Sys.Console'],
  },
  'ha-rules': {
    path: '/cluster/ha/rules',
    entry: '/cluster/ha/rules/{rule}',
    right: ['/', 'Sys.Console'],
  },
  acme: {
    ...{ path: '/cluster/acme/account', entry: '/cluster/acme/account/{name}' },
    ...{ right: modify, rootOnly: true },
  },
  'acme-plugins': {
    ...{ path: '/cluster/acme/plugins', entry: '/cluster/acme/plugins/{id}', key: 'plugin' },
    right: modify,
  },
  zones: sdn('zones', 'zone'),
  nets: sdn('vnets', 'vnet'),
  subnets: {
    ...sdn('vnets/{in}/subnets', 'subnet'),
  },
  controllers: sdn('controllers', 'controller'),
  'address-books': { ...sdn('ipams', 'ipam'), values: {} },
  'name-servers': { ...sdn('dns', 'dns'), values: {} },
}

/** These take a whole disk of the host for themselves. */
export const takesDisk: readonly string[] = [
  ...['pools-zfs', 'pools-lvm', 'pools-thin', 'directories'],
]
/** What is lost with an entry of these, or who no longer gets in, comes back only by hand. */
export const grave: readonly string[] = ['storages', 'users', 'realms', ...takesDisk]

/** Which list is meant. `in`: of which user, group or set. */
export interface Which {
  kind: AnyListKind
  node?: string | undefined
  /** Whose firewall. */
  machine?: Found | undefined
  in?: string | undefined
}

/** The path as the host's description has it: there the user of a key is `{userid}`. */
const inNames: Partial<Record<AnyListKind, string>> = {
  ...{
    members: 'poolid',
    keys: 'userid',
    'group-rules': 'group',
    'set-addresses': 'name',
    'machine-addresses': 'name',
    subnets: 'vnet',
  },
}
const named = (kind: AnyListKind, template: string) =>
  template
    .replace('{in}', `{${inNames[kind] ?? 'in'}}`)
    // Proxmox describes both kinds of machines, with the same words here.
    .replace('{type}/{machine}', 'qemu/{vmid}')

const lastName = (template: string) => /\{([^}]+)\}$/.exec(template)?.[1] ?? ''

function fill(template: string, which: Which, id = ''): string {
  const { machine } = which
  const known: Readonly<Record<string, string | undefined>> = {
    ...{ node: machine?.node ?? which.node, in: which.in },
    ...{ type: machine?.type, machine: machine?.id },
  }
  return template.replace(/\{([^}]+)\}/g, (_, name: string) => {
    const value = name in known ? known[name] : id
    if (!value) throw new Problem('invalid', { detail: name })
    return encodeURIComponent(value)
  })
}

/** Without these Let There Be loses its way in. A new line for the shell changes them. */
function isOurs({ kind, in: parent }: Which, id: string): boolean {
  const user = 'let-there-be@pve'
  if (kind === 'users' || kind === 'keys') return (kind === 'keys' ? parent : id) === user
  if (kind === 'roles') return id.startsWith('let-there-be-')
  if (kind === 'pools') return id === 'let-there-be'
  if (kind === 'cards') return id.startsWith('let-there-be-')
  return kind === 'rights' && id.includes(` ${user}`)
}

const thing = z.record(z.string(), z.unknown())
/** LVM answers with a tree, whose first branches are the groups. */
const answerOf = z.union([
  z.array(thing),
  z.object({ children: z.array(thing), leaf: z.unknown() }).transform(({ children }) => children),
  thing,
  z.null().transform(() => []),
])

const hidden = /^(?:password|token|secret|key|client-key|encryption-key|value)$/i

/** One value as text, as its form shows it. What has a structure of its own is JSON. */
function wordOf(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(Number(value))
  const isPlain = Array.isArray(value) && value.every((one) => typeof one !== 'object')
  return isPlain ? value.join('\n') : JSON.stringify(value)
}

/** The host names a folder by where it is, and wants to hear only the last part. */
const lastPart = (where: string) => where.slice(where.lastIndexOf('/') + 1)

const rightId = (one: Record<string, unknown>) =>
  [one.path, one.ugid, one.roleid].map((part) => wordOf(part) ?? '').join(' ')

function entryOf(which: Which, one: Record<string, unknown>): HostEntry {
  const { entry, key } = places[which.kind]
  const named = entry ? (wordOf(one[key ?? lastName(entry)]) ?? '') : ''
  const id =
    which.kind === 'rights'
      ? rightId(one)
      : which.kind === 'members'
        ? (wordOf(one.vmid) ?? wordOf(one.storage) ?? '')
        : which.kind === 'directories'
          ? lastPart(named)
          : named
  const values = Object.fromEntries(
    Object.entries(one).flatMap(([name, value]) => {
      const word = hidden.test(name) ? undefined : wordOf(value)
      return word === undefined ? [] : [[name, word]]
    }),
  )
  const deed = deedOf(which.kind, values)
  return { id, values, ours: isOurs(which, id), ...(deed && { deed }) }
}

function deedOf(kind: AnyListKind, values: HostEntry['values']): HostDeed | undefined {
  switch (kind) {
    case 'backup-jobs':
      return 'backup'
    case 'replication':
      return 'replicate'
    case 'realm-sync':
      return 'sync'
    case 'realms':
      return ['ldap', 'ad'].includes(values.type ?? '') ? 'sync' : undefined
    case 'factors':
      return values['totp-locked'] === '1' || values['tfa-locked-until'] ? 'unlock' : undefined
    case 'mail':
    case 'local-mail':
    case 'gotify':
    case 'webhooks':
      return 'test'
    default:
      return undefined
  }
}
/** Nobody loses anything by these. */
export const harmless: readonly string[] = [
  ...['backup-jobs', 'replication', 'mail', 'local-mail', 'gotify', 'webhooks'],
]

/** Of a job, what only says when and where it runs. */
const jobOnly = ['id', 'type', 'schedule', 'enabled', 'comment', 'node', 'digest', 'next-run']

/** Does it now. What the host does as a task is given back under its names, one in each line. */
export async function runEntry(
  context: Context,
  { id, ...which }: Which & { id: string },
): Promise<string> {
  const { deed, values } = await readEntry(context, which, id)
  const post = (at: string, more: Call['values'] = {}): Call => ({
    ...{ method: 'POST', path: at, values: more },
  })
  switch (deed) {
    case 'test':
      await ask(context, post(path`/cluster/notifications/targets/${id}/test`), nothing)
      return ''
    case 'unlock':
      await ask(context, { method: 'PUT', path: path`/access/users/${id}/unlock-tfa` }, nothing)
      return ''
    case 'replicate':
      await ask(
        context,
        post(path`/nodes/${values.source ?? ''}/replication/${id}/schedule_now`),
        nothing,
      )
      return ''
    case 'sync': {
      const { scope, 'remove-vanished': removes, realm = id } = values
      const said = { scope, 'remove-vanished': removes }
      return begin(context, post(path`/access/domains/${realm}/sync`, said))
    }
    case 'backup': {
      const { nodes } = await readHosts(context)
      const fields = fieldsOf(await callsOf(context), 'POST /nodes/{node}/vzdump')
      const known = Object.entries(values).filter(
        ([name]) => !jobOnly.includes(name) && fields.some((field) => field.name === name),
      )
      const said = valuesFor(fields, Object.fromEntries(known))
      const begun: string[] = []
      // Each host backs up the machines that it has.
      for (const { name, online } of nodes) {
        if (!online || (values.node && values.node !== name)) continue
        begun.push(await begin(context, post(path`/nodes/${name}/vzdump`, said)))
      }
      return begun.join('\n')
    }
    default:
      throw new Problem('not_found')
  }
}
export async function followEntry(context: Context, begun: string, tell: Listener): Promise<void> {
  for (const task of begun.split('\n').filter(Boolean)) await followTask(context, task, tell)
}

/** What only says where it is, or how it is done. */
const ways = ['node', 'digest', 'delete', 'append', 'lock-token', 'rename']

interface Ways {
  make: { call: string; fields: HostField[]; at: 'list' | 'entry' } | undefined
  change: { call: string; fields: HostField[]; all: HostField[] } | undefined
  remove: string | undefined
}

/** What this version of Proxmox lets people do with it. */
function waysOf(calls: Calls, kind: AnyListKind): Ways {
  const { fixed, ...place } = places[kind]
  const path = named(kind, place.path)
  const entry = place.entry && named(kind, place.entry)
  const parent = inNames[kind]
  // What stands in the path already is no question.
  const isGiven = (name: string) =>
    ways.includes(name) || name === parent || (name === 'vmid' && path.includes('{vmid}'))
  const own = entry && lastName(entry)
  const first = (names: readonly (string | undefined)[]) =>
    names.find((name) => name !== undefined && calls.has(name))
  if (fixed) return { make: undefined, change: undefined, remove: undefined }
  if (kind === 'rights') {
    const call = `PUT ${path}`
    const fields = fieldsOf(calls, call).filter(({ name }) => !ways.includes(name))
    return { make: { call, fields, at: 'list' }, change: undefined, remove: call }
  }
  if (kind === 'members') {
    const call = `PUT ${path}`
    const fields = fieldsOf(calls, call).filter(({ name }) =>
      ['vms', 'storage', 'allow-move'].includes(name),
    )
    return { make: { call, fields, at: 'list' }, change: undefined, remove: call }
  }
  const made = entry ? first([`POST ${path}`, `POST ${entry}`]) : undefined
  const changed = first(entry ? [`PUT ${entry}`] : [`PUT ${path}`, `POST ${path}`])
  const removed = entry === undefined ? undefined : first([`DELETE ${entry}`])
  const all = changed ? fieldsOf(calls, changed) : []
  return {
    make: made
      ? {
          call: made,
          at: made.endsWith(path) ? 'list' : 'entry',
          fields: fieldsOf(calls, made).filter(({ name }) => !isGiven(name)),
        }
      : undefined,
    change: changed
      ? {
          ...{ call: changed, all },
          // An entry keeps its name. Where the host would take another one, that is a field of its own.
          fields: all.filter(({ name }) => !isGiven(name) && name !== own),
        }
      : undefined,
    remove: removed,
  }
}

/** Whether our key may change it, asked for the very place. */
async function lacks(context: Context, which: Which): Promise<string | null> {
  const { right: needed, rootOnly } = places[which.kind]
  if (rootOnly) return 'root'
  const [at, right] = needed
  const place = fill(at, which)
  const path = decodeURIComponent(place)
  const rights = await ask(
    context,
    { path: '/access/permissions', values: { path } },
    z.record(z.string(), z.record(z.string(), z.unknown())),
  )
  return rights[path]?.[right] === undefined ? right : null
}

const listed = async (context: Context, which: Which) => {
  const { path, values = {} } = places[which.kind]
  const call: Call = { path: fill(path, which), values }
  const { data, changes } = await askWhole(context, call, answerOf)
  const list = Array.isArray(data)
    ? data
    : which.kind === 'members'
      ? z.object({ members: z.array(thing) }).parse(data).members
      : [data]
  return { entries: list.map((one) => entryOf(which, one)), list, changes }
}

export async function readList(context: Context, which: Which): Promise<HostList> {
  const [{ entries, list, changes }, calls, lacking] = await Promise.all([
    listed(context, which),
    callsOf(context),
    lacks(context, which),
  ])
  const { make, change, remove } = waysOf(calls, which.kind)
  const { apply, entry } = places[which.kind]
  const waiting = list
    .filter(({ state }) => typeof state === 'string' && apply)
    .map((one) => `${entryOf(which, one).id}: ${String(one.state)}`)
  return {
    entries,
    make: make?.fields ?? null,
    change: change?.fields ?? null,
    remove: remove !== undefined,
    named: entry ? lastName(named(which.kind, entry)) : null,
    serious: { make: takesDisk.includes(which.kind), remove: grave.includes(which.kind) },
    lacks: lacking,
    waiting: changes ?? (waiting.length > 0 ? waiting.join('\n') : null),
  }
}

/** One entry with everything that is set in it. Lists leave some of that out. */
export async function readEntry(
  context: Context,
  which: Which,
  id: string,
): Promise<HostEntry & { digest: string | null }> {
  const { entry } = places[which.kind]
  const calls = await callsOf(context)
  const isAlone = entry !== undefined && calls.has(`GET ${named(which.kind, entry)}`)
  // Below a user, a group or a set there are lists again, not the thing itself.
  const isBranch = ['rule-groups', 'address-sets', 'machine-sets', 'services'].includes(which.kind)
  const { entries } = await listed(context, which)
  const known = entries.find((one) => one.id === id)
  if (!known) throw new Problem('not_found')
  const whole =
    isAlone && !isBranch
      ? await ask(context, { path: fill(entry, which, id) }, z.union([thing, z.array(thing)]))
      : undefined
  const more = whole && !Array.isArray(whole) ? entryOf(which, whole).values : {}
  const values = { ...known.values, ...more }
  return { ...known, values, digest: values.digest ?? null }
}

const isOn = (value: string) => ['1', 'on', 'yes', 'true'].includes(value.toLowerCase())
/** As the host wants to have it. */
const typed = ({ type }: HostField, value: string): string | boolean | string[] =>
  type === 'list'
    ? value
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    : type === 'switch'
      ? isOn(value)
      : value

function valuesFor(fields: readonly HostField[], set: Readonly<Record<string, string>>) {
  return Object.fromEntries(
    Object.entries(set).map(([name, value]) => {
      const field = fields.find((one) => (one.many ? name.replace(/\d+$/, '') : name) === one.name)
      if (!field) throw new Problem('invalid', { detail: name })
      return [name, typed(field, value)] as const
    }),
  )
}

/** Most of it is done at once. Of some the host makes a task, and that has to be over too. */
async function settle(context: Context, call: Call): Promise<string | undefined> {
  const answer = await ask(context, call, z.unknown())
  const task = upid.safeParse(answer)
  if (task.success) await followTask(context, task.data, quiet)
  // The other half of a new key is said this once.
  const key = newKey.safeParse(answer)
  return key.success ? `${key.data['full-tokenid']}=${key.data.value}` : undefined
}
const newKey = z.object({ 'full-tokenid': z.string(), value: z.string() })

const must = <Way>(way: Way | undefined): Way => {
  if (!way) throw new Problem('unsupported_version')
  return way
}

export interface Change extends Which {
  id: string
  set: Record<string, string>
  unset: string[]
  digest?: string | undefined
}

export async function makeEntry(
  context: Context,
  { set, ...which }: Which & { set: Record<string, string> },
): Promise<string | undefined> {
  const { path, entry = '' } = places[which.kind]
  const { call, at, fields } = must(waysOf(await callsOf(context), which.kind).make)
  const name = lastName(named(which.kind, entry))
  const to = at === 'list' ? fill(path, which) : fill(entry, which, set[name])
  // What stands in the path must not be said twice.
  const rest = Object.fromEntries(
    Object.entries(set).filter(([key]) => at === 'list' || key !== name),
  )
  const method = call.startsWith('PUT') ? 'PUT' : 'POST'
  return settle(context, { method, path: to, values: valuesFor(fields, rest) })
}

export async function changeEntry(context: Context, change: Change): Promise<string | undefined> {
  const { id, set, unset, digest, ...which } = change
  if (isOurs(which, id)) throw new Problem('conflict', { detail: 'ours' })
  const { path, entry, whole } = places[which.kind]
  const { call, all, fields } = must(waysOf(await callsOf(context), which.kind).change)
  const before = (await readEntry(context, which, id)).values
  // What has to be said each time is said again, also if only something else changes.
  const again = fields.filter(
    // Proxmox calls `map` optional, and then stumbles over its absence.
    ({ name, needed }) =>
      (whole ? !unset.includes(name) : needed || name === 'map') &&
      set[name] === undefined &&
      before[name] !== undefined,
  )
  const values = valuesFor(fields, {
    ...Object.fromEntries(again.map(({ name }) => [name, before[name] ?? ''])),
    ...set,
  })
  const deletes = all.find(({ name }) => name === 'delete')
  const empty = deletes || whole ? {} : Object.fromEntries(unset.map((name) => [name, '']))
  return settle(context, {
    method: call.startsWith('PUT') ? 'PUT' : 'POST',
    path: fill(entry ?? path, which, id),
    values: {
      ...values,
      ...empty,
      ...(deletes &&
        unset.length > 0 && { delete: deletes.type === 'list' ? unset : unset.join(',') }),
      ...(digest && all.some(({ name }) => name === 'digest') && { digest }),
    },
  })
}

export async function removeEntry(
  context: Context,
  { id, ...which }: Which & { id: string },
): Promise<void> {
  if (isOurs(which, id)) throw new Problem('conflict', { detail: 'ours' })
  const { path, entry = '' } = places[which.kind]
  must(waysOf(await callsOf(context), which.kind).remove)
  if (which.kind === 'rights') {
    const { values } = await readEntry(context, which, id)
    const { type = '', ugid = '', roleid = '' } = values
    const whom = z.enum(['user', 'group', 'token']).parse(type)
    const said = { path: values.path, roles: roleid, [`${whom}s`]: ugid, delete: true }
    await ask(context, { method: 'PUT', path, values: said }, nothing)
    return
  }
  if (which.kind === 'members') {
    const isMachine = /^\d+$/.test(id)
    const said = { [isMachine ? 'vms' : 'storage']: id, delete: true }
    await ask(context, { method: 'PUT', path: fill(path, which), values: said }, nothing)
    return
  }
  const values = {
    ...(which.kind === 'pools-thin' && {
      'volume-group': (await readEntry(context, which, id)).values.vg,
    }),
    // Otherwise a storage without its disk stays behind, and a disk that nothing else can use.
    ...(takesDisk.includes(which.kind) && { 'cleanup-config': true, 'cleanup-disks': true }),
  }
  await settle(context, { method: 'DELETE', path: fill(entry, which, id), values })
}

/** Does what was only written down. */
export function applyList(context: Context, which: Which): Promise<string> {
  const { apply } = places[which.kind]
  if (!apply) throw new Problem('not_found')
  return ask(context, { method: 'PUT', path: fill(apply, which) }, upid)
}
/** Forgets what was only written down. */
export async function forgetList(context: Context, which: Which): Promise<void> {
  const { apply } = places[which.kind]
  if (!apply) throw new Problem('not_found')
  const call: Call =
    which.kind === 'network'
      ? { method: 'DELETE', path: fill(apply, which) }
      : { method: 'POST', path: `${apply}/rollback` }
  await settle(context, call)
}

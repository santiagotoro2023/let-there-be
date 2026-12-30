import { createHash, createPrivateKey, X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * What a host keeps besides machines, as Proxmox VE 9.3.1 does it: every path has a list or one
 * thing, checks what it is given against its own description, and keeps it. Recorded with
 * scripts/testlab/record.mjs.
 */

type Json = Record<string, unknown>
type Values = Record<string, unknown>
interface Described {
  type?: string
  optional?: number
  enum?: unknown[]
}
interface Form {
  properties?: Record<string, Described>
  allOf?: Form[]
  oneOf?: Form[]
  'instance-type'?: string
  'type-property'?: string
}
interface Place {
  path: string
  info: Record<string, { parameters?: Form }>
}

export type Refuse = (status: number, message: string, errors?: Json) => Error
interface Tools {
  node: string
  refuse: Refuse
  /** Whether the key may change more than its own machines. */
  mayAll: () => boolean
  /** Only a machine that is there has a firewall. */
  has: (type: string, id: string) => boolean
  begin: (type: string, id: string, work: () => void) => string
}

const recorded = (name: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'answers', `${name}.json`), 'utf8'))
/** Everything it is given is a text, a number or yes and no. */
const text = (value: unknown): string =>
  typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''

/** What is below these is a list again. */
const branches = [
  ...['/cluster/firewall/groups/{group}', '/cluster/firewall/ipset/{name}'],
  '/cluster/sdn/vnets/{vnet}/subnets',
  ...['qemu', 'lxc'].map((type) => `/nodes/{node}/${type}/{vmid}/firewall/ipset/{name}`),
]
const named: Record<string, string> = {
  '/cluster/acme/plugins': 'plugin',
  '/nodes/{node}/disks/lvmthin': 'lv',
}
const listTypes = (value: unknown) =>
  typeof value === 'string' ? value.split(',').filter(Boolean) : ((value ?? []) as string[])

export function keepLists({ node, refuse, mayAll, has, begin }: Tools) {
  // Machines have their own part, but for their firewall.
  const places = (recorded('settings') as Place[]).filter(
    ({ path }) =>
      (!path.includes('{vmid}') || path.includes('/firewall/')) && !path.endsWith('/vzdump'),
  )
  const kept = new Map<string, Json[] | Json>(
    Object.entries(recorded('lists') as Record<string, Json[] | Json>).map(([path, data]) => [
      path.replace('{node}', node),
      data,
    ]),
  )
  /** The network and virtual networks as they are, while others are written down. */
  const network = `/nodes/${node}/network`
  let jobs = 0
  let running = structuredClone(kept.get(network)) as Json[]

  const match = (path: string): { place: Place; ids: Record<string, string> } | undefined => {
    const parts = path.split('/')
    for (const place of places) {
      const wanted = place.path.split('/')
      if (wanted.length !== parts.length) continue
      const ids: Record<string, string> = {}
      const fits = wanted.every((part, i) => {
        const name = /^\{(.+)\}$/.exec(part)?.[1]
        if (name) ids[name] = decodeURIComponent(parts[i] ?? '')
        return name !== undefined || part === parts[i]
      })
      if (fits) return { place, ids }
    }
    return undefined
  }

  const wrong = (errors: Json) => refuse(400, 'Parameter verification failed.\n', errors)

  /** Only what it knows, and everything it needs. */
  const check = (form: Form | undefined, values: Values, ids: Record<string, string>) => {
    const known = new Map<string, Described>()
    const gather = ({ properties = {}, allOf = [], oneOf = [], ...one }: Form) => {
      for (const [name, about] of Object.entries(properties)) known.set(name, about)
      const decides = one['type-property']
      if (decides) known.set(decides, { type: 'string' })
      for (const other of allOf) gather(other)
      for (const other of oneOf) {
        if (decides && other['instance-type'] === values[decides]) gather(other)
      }
    }
    gather(form ?? {})
    const errors: Json = {}
    for (const name of Object.keys(values)) {
      if (known.has(name) || known.has(name.replace(/\d+$/, '[n]'))) continue
      errors[name] =
        'property is not defined in schema and the schema does not allow additional properties'
    }
    for (const [name, { optional, enum: choices }] of known) {
      const value = values[name]
      if (value === undefined && !optional && !(name in ids)) {
        errors[name] = 'property is missing and it is not optional'
      }
      if (choices && value !== undefined && !choices.map(String).includes(text(value))) {
        errors[name] =
          `value '${text(value)}' does not have a value in the enumeration '${choices.join(', ')}'`
      }
    }
    if (typeof values.cidr === 'string' && !/^[\da-f.:]+(\/\d+)?$/i.test(values.cidr)) {
      errors.cidr = 'invalid format - value does not look like a valid IP address or CIDR network\n'
    }
    if (Object.keys(errors).length > 0) throw wrong(errors)
    return known
  }

  const digestOf = (data: unknown) => createHash('sha1').update(JSON.stringify(data)).digest('hex')
  const listAt = (path: string): Json[] => {
    const found = kept.get(path)
    if (Array.isArray(found)) return found
    const made: Json[] = []
    kept.set(path, made)
    return made
  }
  const number = (list: Json[]) => {
    list.forEach((one, i) => (one.pos = i))
  }
  const without = (one: Json, gone: readonly string[]) =>
    Object.fromEntries(Object.entries(one).filter(([name]) => !gone.includes(name)))

  const isSdn = (path: string) => path.startsWith('/cluster/sdn/')
  const apply = () => {
    for (const [path, list] of kept) {
      if (!isSdn(path) || !Array.isArray(list)) continue
      const left = list.filter(({ state }) => state !== 'deleted')
      kept.set(
        path,
        left.map((one) => without(one, ['state', 'pending'])),
      )
    }
  }

  const rights = (values: Values) => {
    const all = listAt('/access/acl')
    const whom = (['user', 'group', 'token'] as const).flatMap((type) =>
      listTypes(values[`${type}s`]).map((ugid) => ({ type, ugid })),
    )
    for (const roleid of listTypes(values.roles)) {
      for (const { type, ugid } of whom) {
        const isSame = (one: Json) =>
          one.path === values.path && one.ugid === ugid && one.roleid === roleid
        const at = all.findIndex(isSame)
        if (at >= 0) all.splice(at, 1)
        if (!values.delete) {
          all.push({ ...{ path: values.path, type, ugid, roleid }, propagate: 1 })
        }
      }
    }
    return null
  }

  const members = (pool: Json, values: Values) => {
    const all = (pool.members ??= []) as Json[]
    const wanted = [
      ...listTypes(values.vms).map((id) => ({ vmid: Number(id), id: `qemu/${id}`, type: 'qemu' })),
      ...listTypes(values.storage).map((storage) => ({
        ...{ storage, id: `storage/${node}/${storage}`, type: 'storage' },
      })),
    ]
    for (const one of wanted) {
      const at = all.findIndex(({ id }) => id === one.id)
      if (at >= 0) all.splice(at, 1)
      if (!values.delete) all.push(one)
    }
    if (values.comment !== undefined) pool.comment = values.comment
    return null
  }

  /** Making storage of a disk takes the whole disk, and the end of it empties the disk again. */
  const disks = `/nodes/${node}/disks`
  type Pool = 'lvm' | 'lvmthin' | 'directory' | 'zfs'
  const pools = new Map<string, { kind: Pool; name: string; on: string[] }>()
  const poolsOf = (kind: Pool): Json[] => {
    const known = kept.get(`${disks}/${kind}`)
    if (known === undefined) return listAt(`${disks}/${kind}`)
    return Array.isArray(known) ? known : (known.children as Json[])
  }
  const usedAs = { lvm: 'LVM', lvmthin: 'LVM', directory: 'ext4', zfs: 'ZFS' } as const
  const makePool = (kind: Pool, values: Values) => {
    const name = text(values.name)
    const on = listTypes(values.devices ?? values.device)
    const found = listAt(`${disks}/list`).filter(({ devpath }) => on.includes(text(devpath)))
    if (found.length < on.length || found.some(({ used }) => used !== undefined)) {
      throw refuse(500, `device '${on.join(', ')}' is already in use\n`)
    }
    return begin(`${kind}create`, name, () => {
      const size = found.reduce((sum, one) => sum + Number(one.size), 0)
      const looks: Record<Pool, Json> = {
        lvm: { name, size, free: size, lvcount: 0, leaf: 0, children: [] },
        lvmthin: { lv: name, vg: name, lv_size: size, used: 0, lv_state: 'a', lv_type: 't' },
        directory: { path: `/mnt/pve/${name}`, device: on[0], type: 'ext4', options: 'defaults' },
        zfs: { name, size, free: size, alloc: 0, frag: 0, dedup: 1, health: 'ONLINE' },
      }
      poolsOf(kind).push(looks[kind])
      for (const one of found) one.used = usedAs[kind]
      pools.set(`${kind}/${name}`, { kind, name, on })
      if (!Number(values.add_storage ?? 0)) return
      const storage: Record<Pool, Json> = {
        lvm: { type: 'lvm', vgname: name, content: 'images,rootdir', shared: 0 },
        lvmthin: { type: 'lvmthin', vgname: name, thinpool: name, content: 'images,rootdir' },
        directory: {
          ...{ type: 'dir', path: `/mnt/pve/${name}`, is_mountpoint: '1' },
          content: 'backup,snippets,images,iso,vztmpl,rootdir',
        },
        zfs: { type: 'zfspool', pool: name, mountpoint: `/${name}`, content: 'images,rootdir' },
      }
      listAt('/storage').push({ storage: name, nodes: node, ...storage[kind] })
    })
  }
  const removePool = (kind: Pool, name: string, values: Values) => {
    const pool = pools.get(`${kind}/${name}`)
    if (!pool) throw refuse(500, `no such ${kind} '${name}'\n`)
    return begin(`${kind}remove`, name, () => {
      const list = poolsOf(kind)
      const at = list.findIndex((one) =>
        [one.name, one.lv, text(one.path).replace('/mnt/pve/', '')].includes(name),
      )
      list.splice(at, 1)
      pools.delete(`${kind}/${name}`)
      if (values['cleanup-disks']) {
        for (const one of listAt(`${disks}/list`)) {
          if (pool.on.includes(text(one.devpath))) delete one.used
        }
      }
      if (values['cleanup-config']) {
        kept.set(
          '/storage',
          listAt('/storage').filter(({ storage }) => storage !== name),
        )
      }
    })
  }

  /** Where updates come from. */
  interface Source {
    Enabled: number
    [more: string]: unknown
  }
  const sources = recorded('sources') as {
    files: { path: string; repositories: Source[] }[]
    infos: { path: string; index: number }[]
    'standard-repos': { handle: string; status?: number }[]
    added: Record<string, { path: string; repository: Source; info: Json[] }>
  }
  const updatesFrom = (method: string, values: Values) => {
    const { files, infos, added } = sources
    const offers = sources['standard-repos']
    const now = digestOf(files)
    if (method === 'GET') {
      return { files, infos, errors: [], digest: now, 'standard-repos': offers }
    }
    if (values.digest !== undefined && values.digest !== now) {
      throw refuse(
        500,
        'detected modified configuration - file changed by other user? Try again.\n',
      )
    }
    if (method === 'PUT') {
      const offer = offers.find(({ handle }) => handle === values.handle)
      const one = offer && added[offer.handle]
      if (!one) throw refuse(500, `unknown repository '${text(values.handle)}'\n`)
      let file = files.find(({ path }) => path === one.path)
      if (!file) files.push((file = { path: one.path, repositories: [] }))
      infos.push(
        ...one.info.map((info) => ({ ...info, path: one.path, index: file.repositories.length })),
      )
      file.repositories.push(structuredClone(one.repository))
      offer.status = 1
      return null
    }
    const one = files.find(({ path }) => path === values.path)?.repositories[Number(values.index)]
    if (!one) throw refuse(500, `invalid index - ${text(values.index)}\n`)
    one.Enabled = Number(values.enabled)
    return null
  }

  const proofs = `/nodes/${node}/certificates`
  const given = 'pveproxy-ssl.pem'
  const proveWith = (method: string, values: Values) => {
    const others = listAt(`${proofs}/info`).filter(({ filename }) => filename !== given)
    if (method === 'DELETE') {
      kept.set(`${proofs}/info`, others)
      return null
    }
    const pem = text(values.certificates)
    const one = new X509Certificate(pem)
    if (!one.checkPrivateKey(createPrivateKey(text(values.key)))) {
      throw refuse(500, 'unable to verify certificate - key and certificate do not match\n')
    }
    const made = {
      ...{ filename: given, fingerprint: one.fingerprint256, subject: `/${one.subject}`, pem },
      ...{ issuer: `/${one.issuer}`, san: ['proxmox.example.com'] },
      notafter: one.validToDate.getTime() / 1000,
    }
    kept.set(`${proofs}/info`, [...others, made])
    return made
  }

  /** Nothing: it is not one of the lists. */
  return (
    method: string,
    raw: string,
    values: Values,
  ): { data: unknown; changes?: string; total?: number } | undefined => {
    const [, type = '', machine = ''] =
      /^\/nodes\/[^/]+\/(qemu|lxc)\/(\d+)\/firewall\//.exec(raw) ?? []
    if (machine && !has(type, machine)) {
      throw refuse(
        500,
        `Configuration file 'nodes/${node}/${type}/${machine}.conf' does not exist\n`,
      )
    }
    if (raw.endsWith('/firewall/log')) {
      const all = (recorded('logs') as { firewall: string[] }).firewall.filter(
        (line) => !machine || line.startsWith(`${machine} `),
      )
      const lines = (all.length > 0 ? all : ['no content']).map((t, i) => ({ n: i + 1, t }))
      const start = Number(values.start ?? 0)
      return {
        data: lines.slice(start, start + Number(values.limit ?? 50)),
        total: lines.length,
      }
    }
    if (raw === `/nodes/${node}/journal`) {
      const all = (recorded('logs') as { system: string[] }).system
      return { data: ['s=0a1b;i=1', ...all.slice(-Number(values.lastentries)), 's=0a1b;i=9'] }
    }
    if (raw === '/access/permissions') {
      const seen = ['Datastore.Audit', 'Sys.Audit', 'Pool.Audit', 'Mapping.Audit', 'VM.Audit']
      const more = [
        ...['Sys.Modify', 'Sys.Console', 'Sys.PowerMgmt', 'Datastore.Allocate', 'Pool.Allocate'],
        ...['Mapping.Modify', 'User.Modify', 'Group.Allocate', 'Realm.Allocate', 'SDN.Allocate'],
        ...['Permissions.Modify', 'VM.Replicate'],
      ]
      const all = [...seen, ...(mayAll() ? more : [])]
      // What it may do with its machines, it may do with any key.
      if (String(values.path).startsWith('/vms/')) all.push('VM.Config.Network')
      return { data: { [String(values.path)]: Object.fromEntries(all.map((one) => [one, 1])) } }
    }
    const [, target] = /^\/cluster\/notifications\/targets\/([^/]+)\/test$/.exec(raw) ?? []
    if (target) {
      const all = ['smtp', 'sendmail', 'gotify', 'webhook'].flatMap((type) =>
        listAt(`/cluster/notifications/endpoints/${type}`),
      )
      const one = all.find(({ name }) => name === target)
      // A webhook is really called, so that a test can see it arrive.
      if (one?.url) {
        const called = fetch(text(one.url), { method: text(one.method).toUpperCase() })
        return { data: called.then(() => null) }
      }
      if (one) return { data: null }
      throw refuse(500, `target '${target}' does not exist\n`)
    }
    const [, realm] = /^\/access\/domains\/([^/]+)\/sync$/.exec(raw) ?? []
    if (realm) {
      const { server1 } = listAt('/access/domains').find((one) => one.realm === realm) ?? {}
      return {
        data: begin('auth-realm-sync', realm, () => {
          throw new Error(`IO::Socket::INET: connect: No route to host (${text(server1)})`)
        }),
      }
    }
    if (/^\/access\/users\/[^/]+\/unlock-tfa$/.test(raw)) return { data: 1 }
    const [, looked] = new RegExp(`^/nodes/${node}/scan/(\\w+)$`).exec(raw) ?? []
    if (looked) {
      if (!mayAll()) {
        throw refuse(403, 'Permission check failed (/storage, Datastore.Allocate)\n')
      }
      const { there, silent } = recorded('finds') as Record<
        'there' | 'silent',
        Record<string, { data: Json[] | null; message?: string }>
      >
      const at = values.server ?? values.portal ?? values.vg
      const isThere = at === undefined || ['172.30.77.10', 'pve'].includes(text(at))
      const answer = (isThere ? there : silent)[looked]
      if (!answer?.data) throw refuse(500, answer?.message ?? '')
      return { data: answer.data }
    }
    const special = {
      [`/nodes/${node}/apt/repositories`]: updatesFrom,
      [`${proofs}/custom`]: proveWith,
    }[raw]
    if (special) {
      if (method !== 'GET' && !mayAll()) {
        throw refuse(403, `Permission check failed (/nodes/${node}, Sys.Modify)\n`)
      }
      return { data: special(method, values) }
    }
    const found = match(raw)
    if (!found) return undefined
    const { place, ids } = found
    const form = place.info[method]?.parameters
    const isAlone = place.info[method] === undefined
    const key = /\{([^}]+)\}$/.exec(place.path)?.[1]
    const isBranch = branches.includes(place.path)
    const isEntry = key !== undefined && key !== 'node' && !(isBranch && method !== 'DELETE')
    const above = raw.slice(0, raw.lastIndexOf('/'))
    const id = isEntry ? (ids[key] ?? '') : ''
    const idName = named[place.path.slice(0, place.path.lastIndexOf('/'))] ?? key ?? ''
    if (isAlone) return undefined

    if (method === 'GET') {
      if (isEntry) {
        const one = listAt(above).find((each) => String(each[idName]) === id)
        if (!one) throw refuse(500, `no such entry '${id}'\n`)
        // A role is told as what it allows.
        if (above === '/access/roles') {
          return { data: Object.fromEntries(listTypes(one.privs).map((right) => [right, 1])) }
        }
        const isNetwork = above === network
        const inside = above === '/pools' ? { members: [] } : {}
        return {
          data: { ...inside, ...one, ...(!isNetwork && { digest: digestOf(listAt(above)) }) },
        }
      }
      const all = kept.get(raw) ?? (raw.endsWith('/options') ? { digest: digestOf({}) } : [])
      // Only bridges are asked for when a machine gets its network.
      const data =
        raw === network && values.type === 'any_bridge'
          ? (all as Json[]).filter(({ type }) => type === 'bridge')
          : all
      if (raw === network && JSON.stringify(running) !== JSON.stringify(all)) {
        const changed = (all as Json[]).filter(
          (one) => !running.some((old) => JSON.stringify(old) === JSON.stringify(one)),
        )
        const changes = changed.map(
          ({ iface }) => `+auto ${String(iface)}\n+iface ${String(iface)}`,
        )
        return { data, changes: `--- interfaces\n+++ interfaces.new\n${changes.join('\n')}\n` }
      }
      return { data }
    }

    if (!machine && !mayAll()) {
      const right = raw.startsWith('/access/groups') ? 'Group.Allocate' : 'Sys.Modify'
      const at = raw.startsWith('/access/groups') ? '/access/groups' : '/'
      throw refuse(403, `Permission check failed (${at}, ${right})\n`)
    }
    if (method === 'PUT' && raw === network) {
      return {
        data: begin('srvreload', 'networking', () => (running = structuredClone(listAt(raw)))),
      }
    }
    if (method === 'DELETE' && raw === network) {
      kept.set(network, structuredClone(running))
      return { data: null }
    }
    if (method === 'PUT' && raw === '/cluster/sdn')
      return { data: begin('reloadnetworkall', '', apply) }
    const known = check(form, values, ids)
    if (raw === '/access/acl') return { data: rights(values) }
    const [, kind, name] = /\/disks\/(lvm|lvmthin|directory|zfs)(?:\/([^/]+))?$/.exec(raw) ?? []
    if (kind !== undefined) {
      const which = kind as Pool
      return { data: name ? removePool(which, name, values) : makePool(which, values) }
    }

    if (method === 'POST' && isEntry && raw.includes('/token/')) {
      const list = listAt(above)
      list.push({ tokenid: id, privsep: 1, expire: 0, ...values })
      const user = decodeURIComponent(raw.split('/')[3] ?? '')
      const value = '11111111-1111-4111-8111-111111111111'
      return { data: { 'full-tokenid': `${user}!${id}`, info: { privsep: 1 }, value } }
    }
    const typed = Object.fromEntries(
      Object.entries(without(values, ['digest', 'delete'])).map(([name, value]) => {
        const { type } = known.get(name) ?? {}
        return [name, type === 'integer' ? Number(value) : value]
      }),
    )
    if (method === 'POST' && (!isEntry || !listAt(above).some((one) => one[idName] === id))) {
      const at = isEntry ? above : raw
      const list = kept.get(at) ?? listAt(at)
      if (!Array.isArray(list)) {
        kept.set(at, { ...typed, digest: digestOf(typed) })
        return { data: null }
      }
      const isRule = 'action' in typed && 'type' in typed
      if (isRule) {
        list.unshift({ enable: 0, ...typed })
        number(list)
        return { data: null }
      }
      const entry = places.find(
        ({ path }) =>
          path.startsWith(`${place.path}/{`) && !path.slice(place.path.length + 2).includes('/'),
      )
      const own = named[place.path] ?? /\{([^}]+)\}$/.exec(entry?.path ?? '')?.[1] ?? idName
      const isJob = raw === '/cluster/backup'
      const name = text(typed[own] ?? typed.id ?? (id || (isJob ? `backup-${text(++jobs)}` : '')))
      const taken = list.some((one) => String(one[own]) === name)
      if (taken) throw wrong({ [own]: `'${name}' already exists` })
      const isSubnet = raw.endsWith('/subnets')
      const net = isSubnet ? decodeURIComponent(raw.split('/')[4] ?? '') : ''
      const zone = isSubnet
        ? listAt('/cluster/sdn/vnets').find(({ vnet }) => vnet === net)?.zone
        : undefined
      list.push({
        ...typed,
        [own]: isSubnet ? `${String(zone)}-${name.replace('/', '-')}` : name,
        ...(isSdn(raw) && { state: 'new', pending: {} }),
      })
      return { data: null }
    }
    const list = isEntry ? listAt(above) : undefined
    const one = list
      ? list.find((each) => String(each[idName]) === id)
      : (kept.get(raw) as Json | undefined)
    if (method === 'DELETE') {
      if (!list || !one) {
        // Aliases and the like do not mind.
        if (raw.startsWith('/cluster/firewall') || machine) return { data: null }
        throw refuse(500, `no such ${idName} ('${id}')\n`)
      }
      if (isSdn(raw) && one.state === undefined) one.state = 'deleted'
      else list.splice(list.indexOf(one), 1)
      if ('pos' in one) number(list)
      // What was below it goes with it.
      for (const path of kept.keys()) if (path.startsWith(`${raw}/`)) kept.delete(path)
      if (above === '/access/users') {
        kept.set(
          '/access/acl',
          listAt('/access/acl').filter(({ ugid }) => ugid !== id),
        )
      }
      return { data: null }
    }
    if (!one) {
      if (isEntry) throw refuse(500, `no such ${idName} ('${id}')\n`)
      kept.set(raw, typed)
      return { data: null }
    }
    const digest = isEntry ? digestOf(list) : one.digest
    if (values.digest !== undefined && values.digest !== digest) {
      throw refuse(
        500,
        'detected modified configuration - file changed by other user? Try again.\n',
      )
    }
    if (above === '/pools') return { data: members(one, values) }
    // It goes before the one that is there now, and everything else stays as it is.
    if (list && typed.moveto !== undefined) {
      const to = list[Number(typed.moveto)]
      list.splice(list.indexOf(one), 1)
      list.splice(to ? list.indexOf(to) : list.length, 0, one)
      number(list)
      return { data: null }
    }
    const gone = listTypes(values.delete)
    for (const name of gone) Reflect.deleteProperty(one, name)
    // The name servers are written anew each time.
    if (raw.endsWith('/dns')) for (const name of Object.keys(one)) Reflect.deleteProperty(one, name)
    Object.assign(one, typed)
    if (!isEntry && 'digest' in one) one.digest = digestOf(without(one, ['digest']))
    if (isSdn(raw) && one.state === undefined) one.state = 'changed'
    return { data: null }
  }
}

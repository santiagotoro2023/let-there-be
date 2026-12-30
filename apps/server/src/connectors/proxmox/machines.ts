import type {
  HostNode,
  HostsOverview,
  HostStorage,
  HostTask,
  Machine,
  MachineBackup,
  MachineDetails,
  MachineHistory,
  MachineSetting,
  MachineSnapshot,
} from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import type { ConnectionContext } from '../contract.ts'
import * as answers from './answers.ts'
import { ask, path } from './api.ts'

export const config = z.strictObject({
  /** The machine this app runs on, if it is one of them. */
  own: z.string().nullable().default(null),
  /** Others that many things depend on: the VPN, the name server, the way out. */
  protected: z.array(z.string()).max(100).default([]),
})
export type Context = ConnectionContext<z.infer<typeof config>>

/** The pool that `deploy/add-proxmox-host.sh` makes. */
export const ownPool = 'let-there-be'

export const isProtected = ({ config: { own, protected: all } }: Context, id: string): boolean =>
  id === own || all.includes(id)

const all = (context: Context) => ask(context, { path: '/cluster/resources' }, answers.resources)

const isMachine = (one: answers.Resources[number]): one is answers.MachineResource =>
  one.type === 'qemu' || one.type === 'lxc'

/** What it is called at this moment. The big list still has its old name for ten seconds. */
export async function nameOf(context: Context, id: string): Promise<string> {
  const { base, name } = await find(context, id)
  const status = await ask(context, { path: `${base}/status/current` }, answers.machineStatus)
  return status.name ?? name
}

/** Every call wants to know the node, and a machine can move to another one at any time. */
export interface Place {
  id: string
  node: string
  type: 'qemu' | 'lxc'
  /** Its own part of the API. */
  base: string
  name: string
  pool: string | undefined
}
export async function find(context: Context, id: string): Promise<Place> {
  const found = (await all(context)).filter(isMachine).find(({ vmid }) => vmid === id)
  if (!found) throw new Problem('not_found', { detail: 'no_machine' })
  const { node, type, pool, name } = found
  return { id, node, type, pool, name, base: path`/nodes/${node}/${type}/${id}` }
}

function describe(
  context: Context,
  found: answers.MachineResource,
  live: answers.LiveMachine | undefined,
): Machine {
  const { vmid: id, type, node, template, pool = null } = found
  const lock = live ? live.lock : found.lock
  const state = answers.stateOf({ status: live?.status ?? found.status, lock })
  return {
    ...{ id, name: live?.name ?? found.name, node, state, template, pool },
    kind: type === 'qemu' ? 'vm' : 'container',
    lock: lock ?? null,
    tags: answers.tagsOf(live?.tags ?? found.tags),
    cores: live?.cpus ?? found.maxcpu,
    processor: live?.cpu ?? found.cpu,
    memory: { used: live?.mem ?? found.mem, total: live?.maxmem ?? found.maxmem },
    // From the outside nobody sees how full the disk of a virtual machine is.
    disk: {
      used: type === 'lxc' && state === 'running' ? found.disk : null,
      total: live?.maxdisk ?? found.maxdisk,
    },
    uptime: live?.uptime ?? found.uptime,
    protected: isProtected(context, id),
    own: context.config.own === id,
  }
}

/**
 * All of them, on all nodes. The big list comes from the host's own notes of the last ten seconds, so
 * whoever has just started one would see it stopped. What each node says about itself is right.
 */
export async function listMachines(context: Context): Promise<Machine[]> {
  const found = await all(context)
  const nodes = found.filter((one) => one.type === 'node' && one.status === 'online')
  const live = new Map(
    (
      await Promise.all(
        nodes.flatMap((one) =>
          one.type === 'node'
            ? (['qemu', 'lxc'] as const).map((type) =>
                ask(context, { path: path`/nodes/${one.node}/${type}` }, answers.liveMachines)
                  // The others go on, also while one of them does not answer.
                  .catch(() => []),
              )
            : [],
        ),
      )
    )
      .flat()
      .map((one) => [one.vmid, one]),
  )
  return found
    .filter(isMachine)
    .map((one) => describe(context, one, live.get(one.vmid)))
    .sort((one, two) => Number(one.id) - Number(two.id))
}

export async function readHosts(context: Context): Promise<HostsOverview> {
  const [found, status] = await Promise.all([
    all(context),
    ask(context, { path: '/cluster/status' }, answers.clusterStatus),
  ])
  const nodes: HostNode[] = found.flatMap((one) =>
    one.type === 'node'
      ? [
          {
            ...{ name: one.node, online: one.status === 'online', processor: one.cpu },
            ...{ cores: one.maxcpu, uptime: one.uptime },
            memory: { used: one.mem, total: one.maxmem },
            disk: { used: one.disk, total: one.maxdisk },
          },
        ]
      : [],
  )
  const storages: HostStorage[] = found.flatMap((one) =>
    one.type === 'storage'
      ? [
          {
            ...{ name: one.storage, node: one.node, type: one.plugintype, shared: one.shared },
            available: one.status === 'available',
            content: one.content.split(',').filter(Boolean).sort(),
            disk: { used: one.disk, total: one.maxdisk },
          },
        ]
      : [],
  )
  const byName = (one: { name: string }, two: { name: string }) => one.name.localeCompare(two.name)
  return {
    cluster: status.find(({ type }) => type === 'cluster')?.name ?? null,
    nodes: nodes.sort(byName),
    storages: storages.sort(byName),
  }
}

/** Proxmox wants the keys written like this inside of its configuration, and shows them so. */
export const readable = (key: string, value: string): string => {
  if (key !== 'sshkeys') return value
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

async function addressesOf(
  context: Context,
  { base, type }: Place,
): Promise<{ addresses: string[]; answers: boolean }> {
  if (type === 'lxc') {
    const found = await ask(context, { path: `${base}/interfaces` }, answers.containerInterfaces)
    const list = (found ?? [])
      .filter((one) => !answers.isInside(one))
      .flatMap(({ inet, inet6, ...one }) => [
        ...one['ip-addresses'].map((each) => each['ip-address']),
        ...[inet, inet6].filter((each) => each !== undefined),
      ])
    return { addresses: answers.reachable(list), answers: true }
  }
  const call = { path: `${base}/agent/network-get-interfaces` }
  const { result } = await ask(context, call, answers.agentInterfaces)
  const list = result
    .filter((one) => !answers.isInside(one))
    .flatMap((one) => one['ip-addresses'].map((each) => each['ip-address']))
  return { addresses: answers.reachable(list), answers: true }
}

/** What only the program inside a virtual machine knows. */
async function insideOf(context: Context, { base, type }: Place) {
  if (type === 'lxc') return undefined
  const [system, disks] = await Promise.all([
    ask(context, { path: `${base}/agent/get-osinfo` }, answers.agentSystem).catch(() => undefined),
    ask(context, { path: `${base}/agent/get-fsinfo` }, answers.agentDisks).catch(() => undefined),
  ])
  return {
    system: system?.result['pretty-name'] ?? null,
    filled: disks ? answers.filledOf(disks) : [],
  }
}

export async function readMachine(context: Context, id: string): Promise<MachineDetails> {
  const place = await find(context, id)
  const { base, type } = place
  const [list, status, entries] = await Promise.all([
    listMachines(context),
    ask(context, { path: `${base}/status/current` }, answers.machineStatus),
    ask(context, { path: `${base}/pending` }, answers.pending),
  ])
  const known = list.find((one) => one.id === id)
  // It went while we were asking.
  if (!known) throw new Problem('not_found', { detail: 'no_machine' })
  const state = answers.stateOf(status)
  const inside =
    state === 'running' && (type === 'lxc' || status.agent)
      ? // That it says nothing is no failure: at the start it takes a while, or it is not installed.
        await addressesOf(context, place).catch(() => undefined)
      : undefined
  const more = inside && (await insideOf(context, place))
  const settings = entries.map(({ key, value, pending, delete: leaving }): MachineSetting => ({
    key,
    value: value === undefined ? null : readable(key, value),
    pending: pending === undefined ? null : readable(key, pending),
    leaving: Boolean(leaving),
  }))
  return {
    ...known,
    ...{ state, lock: status.lock ?? null },
    addresses: inside?.addresses ?? [],
    ...{ system: more?.system ?? null, filled: more?.filled ?? [] },
    agent: type === 'lxc' ? null : !status.agent ? 'off' : inside ? 'answers' : 'silent',
    settings: settings
      .filter(({ key }) => key !== 'digest')
      .sort((one, two) => one.key.localeCompare(two.key, 'en', { numeric: true })),
    digest: entries.find(({ key }) => key === 'digest')?.value ?? '',
  }
}

export async function readHistory(
  context: Context,
  base: string,
  range: string,
): Promise<MachineHistory> {
  const call = { path: `${base}/rrddata`, values: { timeframe: range, cf: 'AVERAGE' } }
  const points = await ask(context, call, answers.history)
  points.sort((one, two) => one.time - two.time)
  const values = (of: (point: (typeof points)[number]) => number | undefined) =>
    points.map((point) => of(point) ?? null)
  return {
    times: points.map(({ time }) => time),
    processor: values(({ cpu }) => cpu),
    memory: values(({ mem, maxmem, memused = mem, memtotal = maxmem }) =>
      memused !== undefined && memtotal ? memused / memtotal : undefined,
    ),
    received: values(({ netin }) => netin),
    sent: values(({ netout }) => netout),
    read: values(({ diskread }) => diskread),
    written: values(({ diskwrite }) => diskwrite),
  }
}

export async function readSnapshots(context: Context, id: string): Promise<MachineSnapshot[]> {
  const { base } = await find(context, id)
  const found = await ask(context, { path: `${base}/snapshot` }, answers.snapshots)
  // Among them it lists the machine as it is, under this name.
  const now = found.find(({ name }) => name === 'current')
  return found
    .filter((one) => one !== now)
    .map(({ name, description, snaptime, vmstate, parent = null }) => ({
      ...{ name, text: description.trim(), memory: vmstate, parent },
      at: snaptime === undefined ? null : answers.timeOf(snaptime),
      current: now?.parent === name,
    }))
    .sort((one, two) => (two.at ?? '').localeCompare(one.at ?? ''))
}

/** Of one machine, or of all of them. Also of those that are no more. */
export async function readBackups(context: Context, id?: string): Promise<MachineBackup[]> {
  const { nodes, storages } = await readHosts(context)
  const online = new Set(nodes.filter((one) => one.online).map(({ name }) => name))
  const seen = new Set<string>()
  const places = storages.filter(({ name, node, shared, content, available }) => {
    if (!available || !content.includes('backup') || !online.has(node)) return false
    // A shared one says the same on every node.
    if (shared && seen.has(name)) return false
    seen.add(name)
    return true
  })
  const lists = await Promise.all(
    places.map(async ({ name: storage, node }) => {
      const call = {
        path: path`/nodes/${node}/storage/${storage}/content`,
        values: { content: 'backup', vmid: id },
      }
      const found = await ask(context, call, answers.content).catch(() => [])
      return found.flatMap(({ volid, vmid, ctime, size, notes, ...one }): MachineBackup[] =>
        vmid === undefined
          ? []
          : [
              {
                ...{ id: volid, machine: vmid, node, storage, size, notes: notes.trim() },
                kind: (one.subtype ?? volid).includes('lxc') ? 'container' : 'vm',
                at: answers.timeOf(ctime),
                protected: one.protected,
              },
            ],
      )
    }),
  )
  return lists.flat().sort((one, two) => two.at.localeCompare(one.at))
}

/** The one with this ID, and that it belongs to this machine: rights are given for machines. */
export async function findBackup(
  context: Context,
  { id, backup }: { id: string; backup: string },
): Promise<MachineBackup> {
  const found = (await readBackups(context, id)).find((one) => one.id === backup)
  if (found?.machine !== id) throw new Problem('not_found', { detail: 'no_backup' })
  return found
}

const taskStateOf = (status: string | undefined, isOver: boolean): HostTask['state'] => {
  if (!isOver) return 'running'
  if (status === 'OK') return 'done'
  return status?.startsWith('WARNINGS') ? 'warnings' : 'failed'
}

const describeTask = (one: z.infer<typeof answers.tasks>[number]): HostTask => {
  const { upid, node, type, id, user, starttime, endtime, status } = one
  const state = taskStateOf(status, endtime !== undefined)
  return {
    ...{ id: upid, node, kind: type, thing: id, user, state },
    startedAt: answers.timeOf(starttime),
    endedAt: endtime === undefined ? null : answers.timeOf(endtime),
    problem: state === 'failed' ? (status ?? '') : null,
  }
}

export async function readTasks(context: Context, id: string): Promise<HostTask[]> {
  const { node } = await find(context, id)
  const values = { vmid: id, limit: 50, source: 'all' }
  const found = await ask(context, { path: path`/nodes/${node}/tasks`, values }, answers.tasks)
  return found.map(describeTask).sort((one, two) => two.startedAt.localeCompare(one.startedAt))
}

/** The latest ones of all nodes. */
export const readAllTasks = async (context: Context): Promise<HostTask[]> =>
  (await ask(context, { path: '/cluster/tasks' }, answers.tasks))
    .map(describeTask)
    .sort((one, two) => two.startedAt.localeCompare(one.startedAt))

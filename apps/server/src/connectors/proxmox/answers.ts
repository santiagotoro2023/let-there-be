import type { Machine, MachineDetails } from '@let-there-be/shared'
import { z } from 'zod'

/** What Proxmox answers. It is written in Perl, so a number can come as a word and the other way. */

const number = z.coerce.number()
const word = z.coerce.string()
const yes = z.union([z.boolean(), number]).transform(Boolean)

export const version = z.object({ version: z.string() })

const machineResource = z.object({
  type: z.enum(['qemu', 'lxc']),
  vmid: word,
  node: z.string(),
  name: word.default(''),
  status: z.string().default('unknown'),
  template: yes.default(false),
  tags: word.default(''),
  pool: z.string().optional(),
  lock: z.string().optional(),
  maxcpu: number.default(0),
  cpu: number.default(0),
  mem: number.default(0),
  maxmem: number.default(0),
  disk: number.default(0),
  maxdisk: number.default(0),
  uptime: number.default(0),
})
export type MachineResource = z.infer<typeof machineResource>
const nodeResource = z.object({
  type: z.literal('node'),
  node: z.string(),
  status: z.string().default('unknown'),
  cpu: number.default(0),
  maxcpu: number.default(0),
  mem: number.default(0),
  maxmem: number.default(0),
  disk: number.default(0),
  maxdisk: number.default(0),
  uptime: number.default(0),
})
const storageResource = z.object({
  type: z.literal('storage'),
  node: z.string(),
  storage: z.string(),
  status: z.string().default('unknown'),
  plugintype: z.string().default(''),
  shared: yes.default(false),
  content: z.string().default(''),
  disk: number.default(0),
  maxdisk: number.default(0),
})
/** Pools, networks and whatever comes next are not asked for here. */
const otherResource = z.object({ type: z.string() }).transform(() => ({ type: 'other' as const }))
export const resources = z.array(
  z.union([machineResource, nodeResource, storageResource, otherResource]),
)
export type Resources = z.infer<typeof resources>

/** One machine in the list of its node. That one is right at once, the big one after ten seconds. */
export const liveMachines = z.array(
  z.object({
    vmid: word,
    name: word.optional(),
    status: z.string(),
    lock: z.string().optional(),
    cpus: number.optional(),
    cpu: number.default(0),
    mem: number.default(0),
    maxmem: number.default(0),
    maxdisk: number.optional(),
    uptime: number.default(0),
    tags: word.optional(),
  }),
)
export type LiveMachine = z.infer<typeof liveMachines>[number]

export const clusterStatus = z.array(
  z.object({ type: z.string(), name: z.string(), online: yes.optional() }),
)

export const machineStatus = z.object({
  name: word.optional(),
  status: z.string(),
  qmpstatus: z.string().optional(),
  lock: z.string().optional(),
  agent: yes.optional(),
})

export const pending = z.array(
  z.object({
    key: z.string(),
    value: word.optional(),
    pending: word.optional(),
    /** 2: also if it is in use. */
    delete: number.optional(),
  }),
)

export const history = z.array(
  z.object({
    time: number,
    cpu: number.optional(),
    mem: number.optional(),
    maxmem: number.optional(),
    memused: number.optional(),
    memtotal: number.optional(),
    netin: number.optional(),
    netout: number.optional(),
    diskread: number.optional(),
    diskwrite: number.optional(),
  }),
)

export const snapshots = z.array(
  z.object({
    name: z.string(),
    description: word.default(''),
    snaptime: number.optional(),
    vmstate: yes.default(false),
    parent: z.string().optional(),
  }),
)

export const content = z.array(
  z.object({
    volid: z.string(),
    content: z.string(),
    subtype: z.string().optional(),
    format: z.string().default(''),
    vmid: word.optional(),
    ctime: number.default(0),
    size: number.default(0),
    notes: word.default(''),
    protected: yes.default(false),
  }),
)

export const tasks = z.array(
  z.object({
    upid: z.string(),
    node: z.string(),
    type: z.string(),
    id: word.default(''),
    user: z.string(),
    starttime: number,
    endtime: number.optional(),
    status: z.string().optional(),
  }),
)
export const taskLines = z.array(z.object({ n: number, t: z.string() }))

const interfaceOf = z.object({
  name: z.string(),
  'ip-addresses': z.array(z.object({ 'ip-address': z.string() })).default([]),
})
/** What the program inside a virtual machine says. */
/** Networks that only exist inside of a machine, between its containers. */
export const isInside = ({ name }: { name: string }): boolean =>
  /^(?:docker|br-|veth|virbr|cni|podman)/.test(name)

export const agentSystem = z.object({ result: z.object({ 'pretty-name': z.string().optional() }) })
export const agentDisks = z.object({
  result: z.array(
    z.object({
      ...{ name: z.string(), mountpoint: z.string(), type: z.string().default('') },
      // Older programs do not say how much of it is used.
      ...{ 'used-bytes': z.number().optional(), 'total-bytes': z.number().optional() },
    }),
  ),
})
/** One line for each disk. A disk can be there several times, and packed ones are always full. */
export function filledOf({ result }: z.infer<typeof agentDisks>): MachineDetails['filled'] {
  const all = result.flatMap(({ name, mountpoint: place, type, ...bytes }) => {
    const { 'used-bytes': used, 'total-bytes': total } = bytes
    const isDisk = used !== undefined && total && !['squashfs', 'iso9660', 'udf'].includes(type)
    return isDisk ? [{ name, place, used, total }] : []
  })
  return all
    .sort((one, two) => one.place.length - two.place.length || one.place.localeCompare(two.place))
    .filter((one, at) => all.findIndex(({ name }) => name === one.name) === at)
    .map(({ place, used, total }) => ({ place, used, total }))
}

export const agentInterfaces = z.object({ result: z.array(interfaceOf) })
export const containerInterfaces = z
  .array(
    z.object({ ...interfaceOf.shape, inet: z.string().optional(), inet6: z.string().optional() }),
  )
  .nullable()

const onlyInside = /^(127\.|::1$|fe80:|169\.254\.)/i
export const reachable = (addresses: readonly string[]): string[] => [
  ...new Set(
    addresses.map((one) => one.replace(/\/\d+$/, '')).filter((one) => !onlyInside.test(one)),
  ),
]

export const pools = z.array(z.object({ poolid: z.string() }))

export function stateOf({
  status,
  qmpstatus,
  lock,
}: Pick<z.infer<typeof machineStatus>, 'status' | 'qmpstatus' | 'lock'>): Machine['state'] {
  if (lock === 'suspended') return 'suspended'
  if (status === 'stopped') return 'stopped'
  if (qmpstatus === 'paused' || status === 'paused') return 'paused'
  return status === 'running' ? 'running' : 'unknown'
}

/** `a;b` in the configuration, `a,b` and `a b` from people. */
export const tagsOf = (written: string): string[] => written.split(/[;, ]+/).filter(Boolean)

export const timeOf = (seconds: number): string => new Date(seconds * 1000).toISOString()

import type {
  HostImage,
  HostNetwork,
  HostTemplate,
  NewImage,
  NewMachine,
  SentImage,
} from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import type { Arriving, Listener } from '../contract.ts'
import { content, machineStatus, pools, tasks } from './answers.ts'
import { ask, begin, beginWithFile, doNow, followTask, path, quiet } from './api.ts'
import { find, ownPool, readHosts, type Context } from './machines.ts'

/** Making new machines, and fetching what they begin with. */

const kinds = { import: 'disk', iso: 'disc', vztmpl: 'template' } as const
const contents = { disk: 'import', disc: 'iso', template: 'vztmpl' } as const

export async function readImages(context: Context): Promise<HostImage[]> {
  const { storages } = await readHosts(context)
  const lists = await Promise.all(
    storages
      .filter((one) => one.available && one.content.some((each) => each in kinds))
      .map(async ({ name: storage, node }) => {
        const to = path`/nodes/${node}/storage/${storage}/content`
        // The others go on, also while one of them does not answer.
        const found = await ask(context, { path: to }, content).catch(() => [])
        return found.flatMap(({ volid, size, content: of }): HostImage[] =>
          of in kinds
            ? [
                {
                  ...{ id: volid, node, storage, size, kind: kinds[of as keyof typeof kinds] },
                  name: volid.slice(volid.indexOf('/') + 1),
                },
              ]
            : [],
        )
      }),
  )
  return lists.flat().sort((one, two) => one.name.localeCompare(two.name))
}

const networks = z.array(
  z.object({
    iface: z.string(),
    cidr: z.string().optional(),
    gateway: z.string().optional(),
    comments: z.string().optional(),
  }),
)
export async function readNetworks(context: Context): Promise<HostNetwork[]> {
  const { nodes } = await readHosts(context)
  const lists = await Promise.all(
    nodes
      .filter(({ online }) => online)
      .map(async ({ name: node }) => {
        const call = { path: path`/nodes/${node}/network`, values: { type: 'any_bridge' } }
        const found = await ask(context, call, networks).catch(() => [])
        return found.map(({ iface, cidr = null, gateway = null, comments = '' }) => ({
          ...{ name: iface, node, address: cidr, gateway, text: comments.trim() },
        }))
      }),
  )
  return lists.flat()
}

const templates = z.array(
  z.object({
    template: z.string(),
    package: z.string(),
    version: z.string().default(''),
    headline: z.string().default(''),
    section: z.string().default(''),
    architecture: z.string().default(''),
  }),
)
/** `x86_64` or `aarch64`. */
async function processorOf(context: Context, node: string): Promise<string> {
  const { 'current-kernel': kernel } = await ask(
    context,
    { path: path`/nodes/${node}/status` },
    z.object({ 'current-kernel': z.object({ machine: z.string() }) }),
  )
  return kernel.machine
}

export async function readTemplates(context: Context, node: string): Promise<HostTemplate[]> {
  const [found, processor] = await Promise.all([
    ask(context, { path: path`/nodes/${node}/aplinfo` }, templates),
    processorOf(context, node),
  ])
  // Its list has those for every processor, and one for another begins and ends at once.
  const mine = processor === 'aarch64' ? 'arm64' : 'amd64'
  return found
    .filter(({ architecture }) => ['', 'all', mine].includes(architecture))
    .map((one) => ({
      ...{ id: one.template, name: one.package, version: one.version },
      ...{ text: one.headline, section: one.section },
    }))
    .sort((one, two) => one.name.localeCompare(two.name))
}

export const fetchImage = (
  context: Context,
  { node, storage, kind, url, name, checksum }: NewImage,
) =>
  begin(context, {
    path: path`/nodes/${node}/storage/${storage}/download-url`,
    values: {
      ...{ url, filename: name, content: contents[kind] },
      ...(checksum && {
        checksum,
        'checksum-algorithm': checksum.length === 64 ? 'sha256' : 'sha512',
      }),
    },
  })

/** What Proxmox takes for each kind. It looks only once it has the whole file. */
const endings = {
  disk: /\.(qcow2|raw|vmdk|ova)$/,
  disc: /\.(iso|img)$/i,
  template: /\.tar\.(gz|xz|zst|bz2)$/,
} as const

/** Proxmox would write over a file with the same name, also while a machine reads from it. */
export async function mayArrive(
  context: Context,
  { node, storage, kind, name }: SentImage,
): Promise<void> {
  if (!endings[kind].test(name)) throw new Problem('invalid', { detail: 'name' })
  const to = path`/nodes/${node}/storage/${storage}/content`
  const found = await ask(context, { path: to }, content)
  const isThere = found.some(({ volid }) => volid === `${storage}:${contents[kind]}/${name}`)
  if (isThere) throw new Problem('conflict', { detail: 'file_exists' })
}

export const takeImage = (
  context: Context,
  { node, storage, kind, name }: SentImage,
  file: Arriving,
): Promise<string> =>
  beginWithFile(context, path`/nodes/${node}/storage/${storage}/upload`, {
    ...{ values: { content: contents[kind] }, name, file },
  })

/** Under which number a new one is made, and in the place where we may change it. */
export const nextId = (context: Context): Promise<string> =>
  ask(context, { path: '/cluster/nextid' }, z.coerce.string())

/** Whoever connected the host by hand may not have it. */
export async function poolForNew(context: Context): Promise<string | undefined> {
  const found = await ask(context, { path: '/pools' }, pools)
  return found.some(({ poolid }) => poolid === ownPool) ? ownPool : undefined
}

const networkOf = ({ bridge, vlan }: NewMachine['network']): string =>
  `bridge=${bridge}${vlan === null ? '' : `,tag=${String(vlan)}`}`

function addressOf({ address, gateway }: NewMachine['network']): string {
  if (address === null) return 'ip=dhcp'
  const six = address.includes(':') ? '6' : ''
  return `ip${six}=${address}${gateway === null ? '' : `,gw${six}=${gateway}`}`
}

function valuesOf(wish: NewMachine): Record<string, string | number | boolean | undefined> {
  const { kind, cores, memory, disk, storage, image, network, keys = '', user, password } = wish
  const common = {
    ...{ cores, memory, onboot: wish.always },
    nameserver: network.dns ?? undefined,
  }
  if (kind === 'container') {
    return {
      ...{
        ...common,
        hostname: wish.name,
        ostemplate: image ?? '',
        rootfs: `${storage}:${String(disk)}`,
      },
      net0: `name=eth0,${networkOf(network)},${addressOf(network)}`,
      // Root in there is nobody outside. Without the second one, today's systems do not start well.
      ...{ unprivileged: true, features: 'nesting=1' },
      ...{ 'ssh-public-keys': keys.trim() || undefined, password },
      ...wish.more,
    }
  }
  const isReady = image?.includes(':import/') ?? false
  const isWindows = wish.more?.ostype?.startsWith('w') ?? false
  return {
    ...{ ...common, name: wish.name, cpu: 'host', ostype: 'l26', scsihw: 'virtio-scsi-single' },
    // Free places on the disk go back to the host, and each disk gets a thread of its own.
    scsi0: `${storage}:${isReady ? `0,import-from=${String(image)}` : String(disk)},discard=on,ssd=1,iothread=1`,
    ...{ net0: `virtio,${networkOf(network)}`, agent: '1' },
    boot: isReady || image === null ? 'order=scsi0' : 'order=scsi0;ide2',
    ...(isReady && {
      // Not `ide2`: small images have no driver for the drives of a modern machine.
      ...{ scsi1: `${storage}:cloudinit`, ipconfig0: addressOf(network), ciuser: user },
      ...{
        cipassword: password,
        sshkeys: keys.trim() ? encodeURIComponent(keys.trim()) : undefined,
      },
      // Ready systems write to it, and some do not start without.
      serial0: 'socket',
    }),
    ...(!isReady && image !== null && { ide2: `${image},media=cdrom` }),
    // Programs in there that were built for the clock of the hardware expect it so.
    ...(isWindows && { localtime: true }),
    ...wish.more,
  }
}

const disks = z.object({ scsi0: z.string().optional() })
const sizeOf = (disk: string | undefined): number => {
  const [, size, unit = 'G'] = /size=(\d+)([MGT])/.exec(disk ?? '') ?? []
  return Number(size ?? 0) * { M: 1 / 1024, G: 1, T: 1024 }[unit as 'M' | 'G' | 'T']
}

/** What the node is doing with this machine right now. */
async function runningOn(context: Context, node: string, id: string): Promise<string | undefined> {
  const values = { vmid: id, source: 'active' }
  const found = await ask(context, { path: path`/nodes/${node}/tasks`, values }, tasks)
  return found.find(({ endtime }) => endtime === undefined)?.upid
}

/**
 * Makes a machine and everything it needs. A restart of ours can cut this off at any place. So it
 * looks what is there before each step.
 */
export async function makeMachine(
  context: Context,
  wish: NewMachine,
  listener: Listener,
): Promise<void> {
  const { id = '', node, kind, name, disk, start } = wish
  const type = kind === 'vm' ? 'qemu' : 'lxc'
  const base = path`/nodes/${node}/${type}/${id}`
  const there = await ask(context, { path: `${base}/config` }, z.unknown()).catch(
    (error: unknown) => {
      if (error instanceof Problem && error.body.detail === 'no_machine') return undefined
      throw error
    },
  )
  if (there === undefined) {
    const [pool, processor] = await Promise.all([poolForNew(context), processorOf(context, node)])
    // With the slots of a machine of today, which a graphics card wants. Changing it later can take the
    // network away from the system inside.
    const isModern = kind === 'vm' && processor === 'x86_64'
    const values = { vmid: id, pool, ...(isModern && { machine: 'q35' }), ...valuesOf(wish) }
    await followTask(
      context,
      await begin(context, { path: path`/nodes/${node}/${type}`, values }),
      listener,
    )
  } else {
    const running = await runningOn(context, node, id)
    if (running) await followTask(context, running, listener)
  }
  // It is as large as its image. Making it smaller is impossible, so a larger image wins.
  if (kind === 'vm') {
    const { scsi0 } = await ask(context, { path: `${base}/config` }, disks)
    if (scsi0 !== undefined && sizeOf(scsi0) < disk) {
      const values = { disk: 'scsi0', size: `${String(disk)}G` }
      await doNow(context, { method: 'PUT', path: `${base}/resize`, values })
    }
  }
  // Only now, because while it is being made it does not count as one of ours yet, and Proxmox
  // refuses a tag to whoever may change only their own.
  const { status } = await ask(context, { path: `${base}/status/current` }, machineStatus)
  if (start && status === 'stopped') {
    await followTask(context, await begin(context, { path: `${base}/status/start` }), listener)
  }
  listener.say(`${name} (${id}) is ready`)
}

/**
 * Takes back a machine that was only half made. What Proxmox has begun is not stopped but awaited:
 * it kills what has not tidied up within five seconds, and then a locked rest stays behind that only
 * root on the host can delete.
 */
export async function unmakeMachine(
  context: Context,
  { id = '', name }: NewMachine,
): Promise<void> {
  const place = await find(context, id).catch((error: unknown) => {
    if (error instanceof Problem && error.body.code === 'not_found') return undefined
    throw error
  })
  if (!place) return
  const running = await runningOn(context, place.node, id)
  if (running) {
    await followTask(context, running, quiet).catch((error: unknown) => {
      if (context.signal.aborted) throw error
    })
  }
  // One that failed has tidied up itself, and somebody else may have got the number meanwhile.
  const still = await find(context, id).catch(() => undefined)
  if (!still || (still.name !== name && !/^(VM|CT) ?\d+$/.test(still.name))) return
  const status = await ask(context, { path: `${still.base}/status/current` }, machineStatus)
  if (status.status !== 'stopped') await doNow(context, { path: `${still.base}/status/stop` })
  await doNow(context, { method: 'DELETE', path: still.base, values: { purge: true } })
}

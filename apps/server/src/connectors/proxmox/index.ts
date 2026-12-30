import {
  historyRanges,
  hostsOverview,
  hostTask,
  machine,
  machineBackup,
  machineChange,
  machineDetails,
  machineHistory,
  machineId,
  machineName,
  machineKinds,
  machineSnapshot,
  hostCard,
  hostChoice,
  hostChoiceKinds,
  hostFindKinds,
  hostDiskHealth,
  hostDiskName,
  hostEntry,
  hostList,
  hostListKinds,
  machineGuard,
  machineListKinds,
  hostField,
  hostSources,
  hostImage,
  hostNetwork,
  hostStorageName as storageName,
  hostTemplate,
  newImage,
  sentImage,
  newMachine,
  snapshotName,
} from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import { action, connector, read } from '../contract.ts'
import * as answers from './answers.ts'
import { ask, begin, followTask, nodeOf, nothing, path, upid } from './api.ts'
import { readGuard, readGuardLog, readHostLog, switchGuard } from './guard.ts'
import { giveCard, holdsDevice, readCards } from './cards.ts'
import { findStorages, readChoices } from './choices.ts'
import { consoles } from './consoles.ts'
import { inside } from './inside.ts'
import { partitionDisk, readDiskHealth } from './disks.ts'
import {
  addSource,
  readSources,
  removeCertificate,
  setCertificate,
  switchSource,
  useFreeSources,
} from './upkeep.ts'
import { followEnd, followRestart, switchOff, switchOn } from './power.ts'
import {
  applyList,
  changeEntry,
  followEntry,
  forgetList,
  grave,
  harmless,
  makeEntry,
  readEntry,
  readList,
  removeEntry,
  runEntry,
  takesDisk,
} from './lists.ts'
import { machineFields } from './schema.ts'
import {
  fetchImage,
  mayArrive,
  takeImage,
  makeMachine,
  nextId,
  poolForNew,
  readImages,
  readNetworks,
  readTemplates,
  unmakeMachine,
} from './create.ts'
import {
  config,
  find,
  findBackup,
  isProtected,
  listMachines,
  nameOf,
  readAllTasks,
  readBackups,
  readHistory,
  readHosts,
  readMachine,
  readSnapshots,
  readTasks,
  type Context,
} from './machines.ts'

type Config = z.infer<typeof config>

const machines = 'machine'
const hosts = 'host'
const none = z.strictObject({})
const one = z.strictObject({ id: machineId })
const nodeName = z.string().regex(/^[a-zA-Z\d][a-zA-Z\d-]{0,62}$/)
/** `scsi0`, `mp3`, `rootfs`, `unused1`. */
const diskName = z.string().regex(/^[a-z]+\d{0,3}$/)
const flag = z.boolean().default(false)
const values = z.record(z.string().regex(/^[a-z][\w-]{0,60}$/i), z.string().max(65_536))
/** One of the lists of a host. `in`: of which user, group or set. */
const which = {
  kind: z.enum(hostListKinds),
  node: nodeName.optional(),
  in: z.string().min(1).max(200).optional(),
}
const entryId = z.string().max(300)
/** One of the lists of a machine's firewall. */
const guardList = {
  ...one.shape,
  kind: z.enum(machineListKinds),
  in: which.in,
}
const listOf = async (
  context: Context,
  { id, kind, in: parent }: z.infer<z.ZodObject<typeof guardList>>,
) => ({ kind, in: parent, machine: await find(context, id) })
/** Of an entry: `users/marco@pve`, `group-rules/web/0`. */
const entryName = ({
  kind,
  in: parent,
  id,
}: {
  kind: string
  in?: string | undefined
  id: string
}) => [kind, parent, id].filter(Boolean).join('/')
const entries = {
  area: 'host',
  need: 'manage',
  object: entryName,
  name: (_: Context, object: string) =>
    Promise.resolve(object.includes('/') ? object.slice(object.indexOf('/') + 1) : object),
} as const
const gravest = (kinds: readonly string[]) => (_: Context, object: string) =>
  Promise.resolve(kinds.includes(object.split('/')[0] ?? '') ? (3 as const) : (2 as const))
/** Without these nobody reaches the host any more, neither do we. */
const vital = ['pveproxy', 'pvedaemon', 'pve-cluster', 'sshd', 'ssh']

/** What every action on a machine has in common. */
const about = {
  area: machines,
  object: ({ id }: { id: string }) => id,
  name: nameOf,
}
/** Proxmox does it by itself, and we only watch. */
const followed = {
  long: true,
  follow: followTask,
  cancel: async (context: Context, task: string) => {
    const call = { method: 'DELETE', path: path`/nodes/${nodeOf(task)}/tasks/${task}` } as const
    await ask(context, call, nothing)
  },
}
const ended = { ...followed, follow: followEnd }
/** Without a way to cut it off: Proxmox would remember it, and start the machine after its next end. */
const restarted = { long: true, follow: followRestart }
/** Whatever stops or deletes one that others need is as serious as it gets. */
const serious = (level: 1 | 2 | 3) => (context: Context, id: string) =>
  Promise.resolve(isProtected(context, id) ? 3 : level)

const power = (word: string, values: Record<string, string | number | boolean> = {}) => {
  return async (context: Context, { id }: { id: string }) => {
    const { base } = await find(context, id)
    return begin(context, { path: `${base}/status/${word}`, values })
  }
}

async function mustRest(context: Context, id: string): Promise<void> {
  const { base } = await find(context, id)
  const { status } = await ask(context, { path: `${base}/status/current` }, answers.machineStatus)
  if (status !== 'stopped') throw new Problem('conflict', { detail: 'running' })
}

/**
 * What the host itself has cannot be written down with the memory of a machine. Proxmox notices that
 * only in the middle, and then keeps refusing every snapshot until the machine is started again.
 */
async function mustHoldNoDevice(context: Context, id: string): Promise<void> {
  if (await holdsDevice(context, id)) throw new Problem('conflict', { detail: 'device' })
}

async function placeForNew(context: Context) {
  const [newid, pool] = await Promise.all([nextId(context), poolForNew(context)])
  return { newid, pool }
}

const changeOf = (set: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(set).map(([key, value]) => [
      key,
      key === 'sshkeys' ? encodeURIComponent(value.trim()) : value,
    ]),
  )

/** A hypervisor (docs/services/proxmox.md). What is not here yet stands in docs/coverage/proxmox.md. */
export const proxmox = connector<Config>({
  id: 'proxmox',
  accounts: ['shared'],
  areas: [
    {
      id: machines,
      objects: true,
      actions: [
        'machine.make',
        ...['machine.start', 'machine.shutdown', 'machine.restart', 'machine.stop'],
        ...['machine.reset', 'machine.pause', 'machine.suspend', 'machine.resume'],
        ...['machine.change', 'machine.clone', 'machine.template', 'machine.move'],
        ...['machine.delete', 'snapshot.make', 'snapshot.delete', 'snapshot.restore'],
        'machine.card',
        ...['disk.grow', 'disk.move', 'disk.delete', 'backup.make', 'backup.change'],
        ...['backup.restore', 'backup.replace', 'backup.delete'],
        ...['console.screen', 'console.text'],
        ...['firewall.switch', 'firewall.make', 'firewall.change', 'firewall.delete'],
      ],
    },
    {
      id: hosts,
      objects: false,
      actions: [
        ...['image.fetch', 'image.upload', 'template.fetch', 'image.delete', 'console.host'],
        ...[
          'entry.make',
          'entry.change',
          'entry.delete',
          'entry.run',
          'changes.apply',
          'changes.forget',
        ],
        ...['service.run', 'updates.look', 'host.restart', 'host.shutdown'],
        ...['disk.partition', 'source.switch', 'source.add', 'source.free'],
        ...['certificate.set', 'certificate.remove'],
      ],
    },
  ],
  config,
  credentials: [
    { id: 'token', secret: false },
    { id: 'secret', secret: true },
  ],
  every: () => ({ watched: 10, otherwise: 60 }),
  consoles,
  inside,
  health: (context) => ask(context, { path: '/version' }, answers.version),
  reads: [
    read({
      ...{ id: 'machines', area: machines, query: none },
      forModel:
        'Lists all virtual machines and containers with their state, load, memory and disk (bytes; processor from 0 to 1).',
      reply: z.strictObject({ machines: z.array(machine) }),
      run: async (context: Context) => ({ machines: await listMachines(context) }),
      only: (reply, sees) => ({ machines: reply.machines.filter(({ id }) => sees(id)) }),
    }),
    read({
      ...{ id: 'machine', area: machines, query: one, object: about.object },
      forModel: 'Tells everything about one virtual machine or container, also its configuration.',
      reply: machineDetails,
      run: (context: Context, { id }) => readMachine(context, id),
    }),
    read({
      ...{ id: 'fields', area: machines, query: z.strictObject({ kind: z.enum(machineKinds) }) },
      reply: z.strictObject({ fields: z.array(hostField) }),
      run: async (context: Context, { kind }) => ({ fields: await machineFields(context, kind) }),
      // The same for everybody, and about no machine.
      only: (reply) => reply,
    }),
    read({
      ...{ id: 'history', area: machines, object: about.object },
      query: z.strictObject({ ...one.shape, range: z.enum(historyRanges) }),
      reply: machineHistory,
      run: async (context: Context, { id, range }) =>
        readHistory(context, (await find(context, id)).base, range),
    }),
    read({
      ...{ id: 'snapshots', area: machines, query: one, object: about.object },
      forModel: 'Lists the snapshots of one machine.',
      reply: z.strictObject({ snapshots: z.array(machineSnapshot) }),
      run: async (context: Context, { id }) => ({ snapshots: await readSnapshots(context, id) }),
    }),
    read({
      ...{ id: 'backups', area: machines, query: one, object: about.object },
      forModel: 'Lists the backups of one machine.',
      reply: z.strictObject({ backups: z.array(machineBackup) }),
      run: async (context: Context, { id }) => ({ backups: await readBackups(context, id) }),
    }),
    read({
      ...{ id: 'tasks', area: machines, query: one, object: about.object },
      forModel: 'Lists what was done with one machine lately, and whether it worked.',
      reply: z.strictObject({ tasks: z.array(hostTask) }),
      run: async (context: Context, { id }) => ({ tasks: await readTasks(context, id) }),
    }),
    read({
      ...{ id: 'log', area: machines, object: about.object },
      query: z.strictObject({ ...one.shape, task: upid }),
      reply: z.strictObject({ lines: z.array(z.string()) }),
      run: async (context: Context, { id, task }) => {
        // UPID:node:process:start:time:kind:machine:user. Rights are given for the machine.
        if (task.split(':')[6] !== id) throw new Problem('not_found')
        const call = {
          path: path`/nodes/${nodeOf(task)}/tasks/${task}/log`,
          values: { limit: 5000 },
        }
        return { lines: (await ask(context, call, answers.taskLines)).map(({ t }) => t) }
      },
    }),
    read({
      ...{ id: 'guard', area: machines, query: one, object: about.object },
      reply: machineGuard,
      run: (context: Context, { id }) => readGuard(context, id),
    }),
    read({
      ...{ id: 'firewall', area: machines, query: z.strictObject(guardList) },
      ...{ object: about.object, reply: hostList },
      run: async (context: Context, query) => readList(context, await listOf(context, query)),
    }),
    read({
      ...{ id: 'firewall-entry', area: machines, object: about.object },
      query: z.strictObject({ ...guardList, entry: entryId.default('') }),
      reply: hostEntry.extend({ digest: z.string().nullable() }),
      run: async (context: Context, { entry, ...query }) =>
        readEntry(context, await listOf(context, query), entry),
    }),
    read({
      ...{ id: 'firewall-log', area: machines, query: one, object: about.object },
      reply: z.strictObject({ lines: z.array(z.string()) }),
      run: async (context: Context, { id }) => ({ lines: await readGuardLog(context, id) }),
    }),
    read({
      ...{ id: 'hosts', area: hosts, query: none },
      forModel: 'Lists the hosts and their storages: load, memory, free space in bytes.',
      reply: hostsOverview,
      run: (context: Context) => readHosts(context),
    }),
    read({
      ...{ id: 'cards', area: hosts, query: none },
      reply: z.strictObject({ cards: z.array(hostCard) }),
      run: async (context: Context) => ({ cards: await readCards(context) }),
    }),
    read({
      ...{ id: 'list', area: hosts, query: z.strictObject(which) },
      reply: hostList,
      run: (context: Context, query) => readList(context, query),
    }),
    read({
      ...{ id: 'entry', area: hosts, query: z.strictObject({ ...which, id: entryId.default('') }) },
      reply: hostEntry.extend({ digest: z.string().nullable() }),
      run: (context: Context, { id, ...query }) => readEntry(context, query, id),
    }),
    read({
      ...{ id: 'host-log', area: hosts },
      query: z.strictObject({ node: nodeName, of: z.enum(['system', 'firewall']) }),
      reply: z.strictObject({ lines: z.array(z.string()) }),
      run: async (context: Context, query) => ({ lines: await readHostLog(context, query) }),
    }),
    read({
      ...{ id: 'choices', area: hosts, query: z.strictObject({ of: z.enum(hostChoiceKinds) }) },
      reply: z.strictObject({ choices: z.array(hostChoice) }),
      run: async (context: Context, { of }) => ({ choices: await readChoices(context, of) }),
    }),
    read({
      // It lets the host knock at other machines, so looking alone does not give the right to it.
      ...{ id: 'find', area: hosts, need: 'manage' },
      query: z.strictObject({
        ...{ node: nodeName, kind: z.enum(hostFindKinds) },
        // An address, or a group of volumes. Never something that the host takes for an option.
        at: z
          .string()
          .max(255)
          .regex(/^[^-\s][^\s]*$/)
          .optional(),
      }),
      reply: z.strictObject({ choices: z.array(hostChoice) }),
      run: async (context: Context, query) => ({ choices: await findStorages(context, query) }),
    }),
    read({
      ...{ id: 'sources', area: hosts, query: z.strictObject({ node: nodeName }) },
      reply: hostSources,
      run: (context: Context, { node }) => readSources(context, node),
    }),
    read({
      ...{ id: 'disk', area: hosts },
      query: z.strictObject({ node: nodeName, disk: hostDiskName }),
      reply: hostDiskHealth,
      run: (context: Context, query) => readDiskHealth(context, query),
    }),
    read({
      ...{ id: 'images', area: hosts, query: none },
      reply: z.strictObject({ images: z.array(hostImage), networks: z.array(hostNetwork) }),
      run: async (context: Context) => {
        const [images, networks] = await Promise.all([readImages(context), readNetworks(context)])
        return { images, networks }
      },
    }),
    read({
      ...{ id: 'templates', area: hosts, query: z.strictObject({ node: nodeName }) },
      reply: z.strictObject({ templates: z.array(hostTemplate) }),
      run: async (context: Context, { node }) => ({
        templates: await readTemplates(context, node),
      }),
    }),
    read({
      ...{ id: 'host.history', area: hosts },
      query: z.strictObject({ node: nodeName, range: z.enum(historyRanges) }),
      reply: machineHistory,
      run: (context: Context, { node, range }) => readHistory(context, path`/nodes/${node}`, range),
    }),
    read({
      ...{ id: 'host.tasks', area: hosts, query: none },
      reply: z.strictObject({ tasks: z.array(hostTask) }),
      run: async (context: Context) => ({ tasks: await readAllTasks(context) }),
    }),
  ],
  actions: [
    action({
      ...{ id: 'machine.make', area: machines, need: 'manage', level: 1, long: true },
      input: newMachine,
      // A number would be one that somebody may have a right for.
      object: ({ name }) => `new/${name}`,
      name: (_context: Context, object) => Promise.resolve(object.replace(/^new\//, '')),
      hidden: ['password'],
      prepare: async (context: Context, wish) => ({ ...wish, id: await nextId(context) }),
      run: makeMachine,
      undo: unmakeMachine,
    }),
    action({
      ...{ ...about, ...followed, id: 'machine.start', need: 'use', level: 1, input: one },
      forModel: 'Starts a virtual machine or container.',
      run: switchOn,
    }),
    action({
      ...{ ...about, ...ended, id: 'machine.shutdown', need: 'use', level: 2, input: one },
      levelFor: serious(2),
      forModel: 'Shuts a virtual machine or container down in an orderly way.',
      // Without an end it would hang for ever on one that does not listen.
      run: power('shutdown', { timeout: 300 }),
    }),
    action({
      ...{ ...about, ...restarted, id: 'machine.restart', need: 'use', level: 2, input: one },
      levelFor: serious(2),
      forModel: 'Shuts a virtual machine or container down and starts it again.',
      run: power('reboot', { timeout: 300 }),
    }),
    action({
      ...{ ...about, ...ended, id: 'machine.stop', need: 'use', level: 2, input: one },
      levelFor: serious(2),
      run: switchOff,
    }),
    action({
      ...{ ...about, ...followed, id: 'machine.reset', need: 'use', level: 2, input: one },
      levelFor: serious(2),
      run: power('reset'),
    }),
    action({
      ...{ ...about, ...followed, id: 'machine.pause', need: 'use', level: 2, input: one },
      levelFor: serious(2),
      run: power('suspend'),
    }),
    action({
      ...{ ...about, ...followed, id: 'machine.suspend', need: 'use', level: 2, input: one },
      levelFor: serious(2),
      run: async (context: Context, { id }) => {
        await mustHoldNoDevice(context, id)
        return power('suspend', { todisk: true })(context, { id })
      },
    }),
    action({
      ...{ ...about, ...followed, id: 'machine.resume', need: 'use', level: 1, input: one },
      run: power('resume'),
    }),
    action({
      ...{ ...about, ...restarted, id: 'machine.card', need: 'manage', level: 2 },
      levelFor: serious(2),
      input: z.strictObject({ ...one.shape, card: z.string().max(200).nullable() }),
      run: giveCard,
    }),
    action({
      ...{ ...about, id: 'machine.change', need: 'manage', level: 2, input: machineChange },
      run: async (context: Context, { id, set, unset, forget = [], digest }) => {
        // Taking an unused disk out of the configuration deletes it, and that is another question.
        if ([...unset, ...forget].some((key) => key.startsWith('unused'))) {
          throw new Problem('invalid', { detail: 'unused' })
        }
        const { base, type } = await find(context, id)
        const list = (keys: readonly string[]) => (keys.length > 0 ? keys.join(',') : undefined)
        const call = { path: `${base}/config` }
        if (forget.length > 0) {
          await ask(
            context,
            { ...call, method: 'PUT', values: { revert: list(forget), digest } },
            nothing,
          )
        }
        if (Object.keys(set).length + unset.length === 0) return
        const values = {
          ...changeOf(set),
          delete: list(unset),
          ...(forget.length === 0 && { digest }),
        }
        if (type === 'lxc') await ask(context, { ...call, method: 'PUT', values }, nothing)
        else {
          // Only this way it takes the time that a new disk needs.
          const task = await ask(context, { ...call, method: 'POST', values }, upid.nullable())
          const quiet = { say: () => undefined, measure: () => undefined }
          if (task) await followTask(context, task, quiet)
        }
      },
    }),
    action({
      ...{ ...about, id: 'firewall.switch', need: 'manage', level: 2 },
      input: z.strictObject({ ...one.shape, on: z.boolean() }),
      run: (context: Context, { id, on }) => switchGuard(context, id, on),
    }),
    action({
      ...{ ...about, id: 'firewall.make', need: 'manage', level: 2 },
      input: z.strictObject({ ...guardList, set: values }),
      run: async (context: Context, { set, ...query }) => {
        await makeEntry(context, { ...(await listOf(context, query)), set })
      },
    }),
    action({
      ...{ ...about, id: 'firewall.change', need: 'manage', level: 2 },
      input: z.strictObject({
        ...{ ...guardList, entry: entryId, set: values },
        unset: z.array(z.string().max(60)).max(100),
        digest: z.string().max(100).optional(),
      }),
      run: async (context: Context, { entry, set, unset, digest, ...query }) => {
        const list = await listOf(context, query)
        await changeEntry(context, { ...list, id: entry, set, unset, digest })
      },
    }),
    action({
      ...{ ...about, id: 'firewall.delete', need: 'manage', level: 2 },
      input: z.strictObject({ ...guardList, entry: entryId }),
      run: async (context: Context, { entry, ...query }) =>
        removeEntry(context, { ...(await listOf(context, query)), id: entry }),
    }),
    action({
      ...{ ...about, ...followed, id: 'machine.clone', need: 'manage', level: 2 },
      input: z.strictObject({
        ...{ ...one.shape, name: machineName, full: z.boolean(), node: nodeName.optional() },
        ...{ storage: storageName.optional(), snapshot: snapshotName.optional() },
      }),
      run: async (context: Context, { id, name, full, storage, snapshot, node }) => {
        const { base, type } = await find(context, id)
        const values = {
          ...(await placeForNew(context)),
          ...{ [type === 'qemu' ? 'name' : 'hostname']: name, target: node, snapname: snapshot },
          // A linked one stays on the storage of the original.
          ...{ full, ...(full && { storage }) },
        }
        return begin(context, { path: `${base}/clone`, values })
      },
    }),
    action({
      ...{ ...about, id: 'machine.template', need: 'manage', level: 3, input: one },
      check: (context: Context, { id }) => mustRest(context, id),
      run: async (context: Context, { id }) => {
        const { base, type } = await find(context, id)
        const call = { method: 'POST', path: `${base}/template` } as const
        const task = await ask(context, call, upid.nullable())
        const quiet = { say: () => undefined, measure: () => undefined }
        if (type === 'qemu' && task) await followTask(context, task, quiet)
      },
    }),
    action({
      ...{ ...about, ...followed, id: 'machine.move', need: 'manage', level: 2 },
      levelFor: serious(2),
      input: z.strictObject({ ...one.shape, node: nodeName, storage: storageName.optional() }),
      run: async (context: Context, { id, node, storage }) => {
        const { base, type } = await find(context, id)
        const { status } = await ask(
          context,
          { path: `${base}/status/current` },
          answers.machineStatus,
        )
        const isOn = status !== 'stopped'
        const values =
          type === 'qemu'
            ? { online: isOn, 'with-local-disks': true, targetstorage: storage }
            : // A container cannot move while it runs. It is stopped here and started there.
              { restart: isOn, 'target-storage': storage }
        return begin(context, { path: `${base}/migrate`, values: { target: node, ...values } })
      },
    }),
    action({
      ...{ ...about, ...followed, id: 'machine.delete', need: 'manage', level: 3, input: one },
      check: async (context: Context, { id }) => {
        if (context.config.own === id) throw new Problem('conflict', { detail: 'own_machine' })
        await mustRest(context, id)
      },
      run: async (context: Context, { id }) => {
        const { base } = await find(context, id)
        // Also out of the plans for backups and copies. The backups themselves stay.
        return begin(context, { method: 'DELETE', path: base, values: { purge: true } })
      },
    }),

    action({
      ...{ ...about, ...followed, id: 'snapshot.make', need: 'use', level: 1 },
      forModel: 'Takes a snapshot of a machine, to go back to after an experiment.',
      input: z.strictObject({
        ...{ ...one.shape, name: snapshotName, text: z.string().max(4000).default('') },
        memory: flag,
      }),
      run: async (context: Context, { id, name, text, memory }) => {
        if (memory) await mustHoldNoDevice(context, id)
        const { base, type } = await find(context, id)
        const values = {
          ...{ snapname: name, description: text || undefined },
          ...(type === 'qemu' && { vmstate: memory }),
        }
        return begin(context, { path: `${base}/snapshot`, values })
      },
    }),
    action({
      ...{ ...about, ...followed, id: 'snapshot.delete', need: 'manage', level: 2 },
      input: z.strictObject({ ...one.shape, name: snapshotName }),
      run: async (context: Context, { id, name }) => {
        const { base } = await find(context, id)
        return begin(context, { method: 'DELETE', path: `${base}/snapshot/${name}` })
      },
    }),
    action({
      ...{ ...about, ...followed, id: 'snapshot.restore', need: 'manage', level: 3 },
      input: z.strictObject({ ...one.shape, name: snapshotName, start: flag }),
      run: async (context: Context, { id, name, start }) => {
        const { base } = await find(context, id)
        return begin(context, { path: `${base}/snapshot/${name}/rollback`, values: { start } })
      },
    }),

    action({
      ...{ ...about, ...followed, id: 'disk.grow', need: 'manage', level: 2 },
      input: z.strictObject({
        ...{ ...one.shape, disk: diskName },
        /** How much it gets in addition, in GiB. */
        by: z.int().min(1).max(100_000),
      }),
      run: async (context: Context, { id, disk, by }) => {
        const { base } = await find(context, id)
        const values = { disk, size: `+${String(by)}G` }
        return begin(context, { method: 'PUT', path: `${base}/resize`, values })
      },
    }),
    action({
      ...{ ...about, ...followed, id: 'disk.move', need: 'manage', level: 2 },
      input: z.strictObject({ ...one.shape, disk: diskName, storage: storageName, keep: flag }),
      run: async (context: Context, { id, disk, storage, keep }) => {
        const { base, type } = await find(context, id)
        const [word, name] = type === 'qemu' ? ['move_disk', 'disk'] : ['move_volume', 'volume']
        const values = { [name]: disk, storage, delete: !keep }
        return begin(context, { path: `${base}/${word}`, values })
      },
    }),
    action({
      ...{ ...about, id: 'disk.delete', need: 'manage', level: 3 },
      // Only one that is detached already.
      input: z.strictObject({ ...one.shape, disk: z.string().regex(/^unused\d{1,3}$/) }),
      run: async (context: Context, { id, disk }) => {
        const { base } = await find(context, id)
        await ask(
          context,
          { method: 'PUT', path: `${base}/config`, values: { delete: disk } },
          nothing,
        )
      },
    }),

    action({
      ...{ ...about, ...followed, id: 'backup.make', need: 'use', level: 1 },
      forModel: 'Backs a machine up now.',
      input: z.strictObject({
        ...{ ...one.shape, storage: storageName.optional(), protected: flag },
        /** `snapshot` goes on meanwhile, `suspend` pauses it for a moment, `stop` shuts it down. */
        mode: z.enum(['snapshot', 'suspend', 'stop']).default('snapshot'),
        notes: z.string().max(1000).default(''),
      }),
      run: async (context: Context, { id, storage, mode, notes, protected: keep }) => {
        const { node, name } = await find(context, id)
        const { storages } = await readHosts(context)
        const place =
          storage ??
          storages.find(
            (each) => each.available && each.node === node && each.content.includes('backup'),
          )?.name
        if (!place) throw new Problem('conflict', { detail: 'no_backup_storage' })
        const values = {
          ...{ vmid: id, storage: place, mode, compress: 'zstd' },
          ...{ 'notes-template': notes || name, ...(keep && { protected: true }) },
          // Mails about it are for those that run by plan.
          'notification-mode': 'notification-system',
        }
        return begin(context, { path: path`/nodes/${node}/vzdump`, values })
      },
    }),
    action({
      ...{ ...about, id: 'backup.change', need: 'manage', level: 1 },
      input: z.strictObject({
        ...{ ...one.shape, backup: z.string().max(500) },
        ...{ protected: z.boolean().optional(), notes: z.string().max(1000).optional() },
      }),
      run: async (context: Context, { id, backup, ...values }) => {
        const { node, storage } = await findBackup(context, { id, backup })
        const to = path`/nodes/${node}/storage/${storage}/content/${backup}`
        await ask(context, { method: 'PUT', path: to, values }, nothing)
      },
    }),
    action({
      ...{ ...about, name: nameOrId, ...followed, id: 'backup.restore', need: 'manage', level: 2 },
      input: z.strictObject({
        ...{ ...one.shape, backup: z.string().max(500), storage: storageName.optional() },
        name: machineName.optional(),
        start: flag,
      }),
      run: async (context: Context, { id, backup, storage, name, start }) => {
        const found = await findBackup(context, { id, backup })
        const { newid, pool } = await placeForNew(context)
        const isVm = found.kind === 'vm'
        const values = {
          ...{ vmid: newid, pool, storage, start, unique: true },
          ...(isVm ? { archive: backup, name } : { ostemplate: backup, restore: true }),
          ...(!isVm && { hostname: name }),
        }
        return begin(context, {
          path: path`/nodes/${found.node}/${isVm ? 'qemu' : 'lxc'}`,
          values,
        })
      },
    }),
    action({
      ...{ ...about, ...followed, id: 'backup.replace', need: 'manage', level: 3 },
      input: z.strictObject({ ...one.shape, backup: z.string().max(500), start: flag }),
      check: (context: Context, { id }) => mustRest(context, id),
      run: async (context: Context, { id, backup, start }) => {
        const [found, { type, node }] = await Promise.all([
          findBackup(context, { id, backup }),
          find(context, id),
        ])
        if (found.kind !== (type === 'qemu' ? 'vm' : 'container')) {
          throw new Problem('conflict', { detail: 'other_kind' })
        }
        const values = {
          ...{ vmid: id, force: true, start },
          ...(type === 'qemu' ? { archive: backup } : { ostemplate: backup, restore: true }),
        }
        return begin(context, { path: path`/nodes/${node}/${type}`, values })
      },
    }),
    action({
      ...{ ...about, name: nameOrId, ...followed, id: 'backup.delete', need: 'manage', level: 3 },
      input: z.strictObject({ ...one.shape, backup: z.string().max(500) }),
      run: async (context: Context, { id, backup }) => {
        const found = await findBackup(context, { id, backup })
        if (found.protected) throw new Problem('conflict', { detail: 'protected' })
        const to = path`/nodes/${found.node}/storage/${found.storage}/content/${backup}`
        return begin(context, { method: 'DELETE', path: to })
      },
    }),

    action({
      ...{ ...followed, id: 'image.fetch', area: hosts, need: 'manage', level: 1 },
      input: newImage,
      object: ({ name }) => name,
      run: fetchImage,
    }),
    action({
      ...{ ...followed, id: 'image.upload', area: hosts, need: 'manage', level: 1 },
      input: sentImage,
      object: ({ name }) => name,
      check: mayArrive,
      takes: takeImage,
      run: () => {
        throw new Problem('invalid', { detail: 'file' })
      },
    }),
    action({
      ...{ ...followed, id: 'template.fetch', area: hosts, need: 'manage', level: 1 },
      input: z.strictObject({
        ...{ node: nodeName, storage: storageName },
        template: z.string().regex(/^[\w.+-]{1,300}$/),
      }),
      object: ({ template }) => template,
      run: (context: Context, { node, storage, template }) =>
        begin(context, { path: path`/nodes/${node}/aplinfo`, values: { storage, template } }),
    }),
    action({
      ...{ ...followed, id: 'image.delete', area: hosts, need: 'manage', level: 2 },
      input: z.strictObject({
        node: nodeName,
        // Backups have their own way, with a harder question.
        image: z.string().regex(/^[\w.-]+:(?:import|iso|vztmpl)\/[^,\s]{1,300}$/),
      }),
      object: ({ image }) => image,
      run: (context: Context, { node, image }) => {
        const storage = image.slice(0, image.indexOf(':'))
        const to = path`/nodes/${node}/storage/${storage}/content/${image}`
        return begin(context, { method: 'DELETE', path: to })
      },
    }),
    action({
      ...{ ...entries, id: 'entry.make', level: 2, levelFor: gravest(takesDisk), tells: true },
      input: z.strictObject({ ...which, id: entryId, set: values }),
      run: (context: Context, input) => makeEntry(context, input),
    }),
    action({
      ...{ ...entries, id: 'entry.change', level: 2, tells: true },
      input: z.strictObject({
        ...{ ...which, id: entryId, set: values },
        unset: z.array(z.string().max(60)).max(100),
        digest: z.string().max(100).optional(),
      }),
      run: (context: Context, input) => changeEntry(context, input),
    }),
    action({
      ...{ ...entries, id: 'entry.delete', level: 2, levelFor: gravest(grave) },
      input: z.strictObject({ ...which, id: entryId }),
      run: (context: Context, input) => removeEntry(context, input),
    }),
    action({
      ...{ ...entries, id: 'entry.run', level: 2, long: true, follow: followEntry },
      input: z.strictObject({ ...which, id: entryId }),
      levelFor: (_: Context, object) =>
        Promise.resolve(harmless.includes(object.split('/')[0] ?? '') ? 1 : 2),
      run: (context: Context, input) => runEntry(context, input),
    }),
    action({
      ...{ ...followed, id: 'changes.apply', area: hosts, need: 'manage', level: 3 },
      input: z.strictObject({ kind: which.kind, node: nodeName.optional() }),
      // The network of one host, or the virtual networks of all of them.
      object: ({ node }) => node ?? 'cluster',
      levelFor: (_: Context, object) => Promise.resolve(object === 'cluster' ? 2 : 3),
      run: (context: Context, input) => applyList(context, input),
    }),
    action({
      ...{ id: 'changes.forget', area: hosts, need: 'manage', level: 2 },
      input: z.strictObject({ kind: which.kind, node: nodeName.optional() }),
      object: ({ node }) => node ?? 'cluster',
      run: (context: Context, input) => forgetList(context, input),
    }),
    action({
      ...{ ...followed, id: 'service.run', area: hosts, need: 'manage', level: 2 },
      input: z.strictObject({
        node: nodeName,
        service: z.string().regex(/^[\w@.-]{1,80}$/),
        what: z.enum(['start', 'stop', 'restart', 'reload']),
      }),
      object: ({ service }) => service,
      levelFor: (_: Context, service) => Promise.resolve(vital.includes(service) ? 3 : 2),
      run: (context: Context, { node, service, what }) =>
        begin(context, { path: path`/nodes/${node}/services/${service}/${what}` }),
    }),
    action({
      ...{ ...followed, id: 'updates.look', area: hosts, need: 'manage', level: 1 },
      input: z.strictObject({ node: nodeName }),
      object: ({ node }) => node,
      run: (context: Context, { node }) =>
        begin(context, { path: path`/nodes/${node}/apt/update` }),
    }),
    action({
      ...{ id: 'source.switch', area: hosts, need: 'manage', level: 1 },
      input: z.strictObject({
        ...{ node: nodeName, path: z.string().regex(/^\/etc\/apt\/[\w./-]+$/) },
        ...{ index: z.number().int().min(0), enabled: z.boolean(), digest: z.string().max(80) },
      }),
      object: ({ path: file }) => file,
      run: (context: Context, input) => switchSource(context, input),
    }),
    action({
      ...{ id: 'source.add', area: hosts, need: 'manage', level: 1 },
      input: z.strictObject({
        ...{ node: nodeName, handle: z.string().regex(/^[a-z-]{1,60}$/) },
        digest: z.string().max(80),
      }),
      object: ({ handle }) => handle,
      run: (context: Context, input) => addSource(context, input),
    }),
    action({
      ...{ id: 'source.free', area: hosts, need: 'manage', level: 1 },
      input: z.strictObject({ node: nodeName }),
      object: ({ node }) => node,
      run: (context: Context, { node }) => useFreeSources(context, node),
    }),
    action({
      ...{ id: 'certificate.set', area: hosts, need: 'manage', level: 2 },
      input: z.strictObject({
        node: nodeName,
        certificates: z.string().min(1).max(100_000),
        key: z.string().min(1).max(20_000),
      }),
      hidden: ['key'],
      object: ({ node }) => node,
      run: (context: Context, input) => setCertificate(context, input),
    }),
    action({
      ...{ id: 'certificate.remove', area: hosts, need: 'manage', level: 2 },
      input: z.strictObject({ node: nodeName }),
      object: ({ node }) => node,
      run: (context: Context, { node }) => removeCertificate(context, node),
    }),
    action({
      ...{ ...followed, id: 'disk.partition', area: hosts, need: 'manage', level: 3 },
      input: z.strictObject({ node: nodeName, disk: hostDiskName }),
      object: ({ disk }) => disk,
      run: (context: Context, input) => partitionDisk(context, input),
    }),
    ...(['restart', 'shutdown'] as const).map((what) =>
      action({
        ...{ id: `host.${what}`, area: hosts, need: 'manage', level: 3 as const },
        input: z.strictObject({ node: nodeName }),
        object: ({ node }) => node,
        run: (context: Context, { node }) =>
          ask(
            context,
            {
              ...{ method: 'POST', path: path`/nodes/${node}/status` },
              values: { command: what === 'restart' ? 'reboot' : 'shutdown' },
            },
            nothing,
          ),
      }),
    ),
  ],
})

/** Its machine may be gone. Then what is left of it is known by its number. */
async function nameOrId(context: Context, id: string): Promise<string> {
  try {
    return await nameOf(context, id)
  } catch {
    return id
  }
}

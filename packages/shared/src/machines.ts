import { z } from 'zod'

/** Virtual machines and containers, whichever program runs them (docs/services/proxmox.md). */

export const machineKinds = ['vm', 'container'] as const
export type MachineKind = (typeof machineKinds)[number]

/** `suspended`: its memory lies on a disk. `unknown`: the host it is on does not answer. */
export const machineStates = ['running', 'stopped', 'paused', 'suspended', 'unknown'] as const
export type MachineState = (typeof machineStates)[number]

/** In bytes. Without `used` it is not known, which is so for the disks of virtual machines. */
const amount = z.strictObject({ used: z.number().nullable(), total: z.number() })

export const machineId = z.string().regex(/^[1-9]\d{2,8}$/)

export const machine = z.strictObject({
  id: machineId,
  name: z.string(),
  kind: z.enum(machineKinds),
  /** The host it is on. */
  node: z.string(),
  state: z.enum(machineStates),
  /** What is being done with it, for example `backup`. Until then it refuses everything else. */
  lock: z.string().nullable(),
  template: z.boolean(),
  tags: z.array(z.string()),
  pool: z.string().nullable(),
  cores: z.number(),
  /** Of all its cores, from 0 to 1. */
  processor: z.number(),
  memory: amount,
  disk: amount,
  /** In seconds. */
  uptime: z.number(),
  /** Stopping it is as serious as deleting it (docs/SECURITY.md section 7). */
  protected: z.boolean(),
  /** This app runs on it. */
  own: z.boolean(),
})
export type Machine = z.infer<typeof machine>

/** One line of its configuration, in the words of the host. */
export const machineSetting = z.strictObject({
  key: z.string(),
  /** Empty if it is only going to be there. */
  value: z.string().nullable(),
  /** What it becomes at the next start. */
  pending: z.string().nullable(),
  /** Gone after the next start. */
  leaving: z.boolean(),
})
export type MachineSetting = z.infer<typeof machineSetting>

export const machineDetails = z.strictObject({
  ...machine.shape,
  addresses: z.array(z.string()),
  /** The program inside a virtual machine that tells the host about it. `null` for containers. */
  agent: z.enum(['answers', 'silent', 'off']).nullable(),
  /** What runs in there, as it calls itself. Only a virtual machine whose program answers. */
  system: z.string().nullable(),
  /** How full its disks are, seen from inside. */
  filled: z.array(z.strictObject({ place: z.string(), used: z.number(), total: z.number() })),
  settings: z.array(machineSetting),
  /** Changes whenever the configuration does. */
  digest: z.string(),
})
export type MachineDetails = z.infer<typeof machineDetails>

export const historyRanges = ['hour', 'day', 'week', 'month', 'year'] as const
export type HistoryRange = (typeof historyRanges)[number]

/** `null` where nothing was measured. */
const values = z.array(z.number().nullable())
export const machineHistory = z.strictObject({
  /** In seconds since 1970. */
  times: z.array(z.number()),
  /** From 0 to 1. */
  processor: values,
  memory: values,
  /** In bytes per second. */
  received: values,
  sent: values,
  read: values,
  written: values,
})
export type MachineHistory = z.infer<typeof machineHistory>

export const snapshotName = z.string().regex(/^[a-zA-Z][\w-]{1,39}$/)
export const machineSnapshot = z.strictObject({
  name: z.string(),
  text: z.string(),
  at: z.string().nullable(),
  /** The memory was kept too, so it goes on where it was. */
  memory: z.boolean(),
  /** The one it was made after. */
  parent: z.string().nullable(),
  /** The machine as it is now goes on from this one. */
  current: z.boolean(),
})
export type MachineSnapshot = z.infer<typeof machineSnapshot>

export const machineBackup = z.strictObject({
  /** Under which it is known at the host, for example `local:backup/vzdump-…`. */
  id: z.string(),
  machine: z.string(),
  kind: z.enum(machineKinds),
  node: z.string(),
  storage: z.string(),
  at: z.string(),
  size: z.number(),
  notes: z.string(),
  /** Is not deleted by any rule, and by nobody until this is taken off. */
  protected: z.boolean(),
})
export type MachineBackup = z.infer<typeof machineBackup>

export const hostTask = z.strictObject({
  id: z.string(),
  node: z.string(),
  /** In the words of the host, for example `qmstart`. */
  kind: z.string(),
  /** Mostly the number of a machine. */
  thing: z.string(),
  user: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  state: z.enum(['running', 'done', 'warnings', 'failed']),
  /** Why it failed, in the words of the host. */
  problem: z.string().nullable(),
})
export type HostTask = z.infer<typeof hostTask>

export const hostNode = z.strictObject({
  name: z.string(),
  online: z.boolean(),
  /** From 0 to 1. */
  processor: z.number(),
  cores: z.number(),
  memory: amount,
  disk: amount,
  uptime: z.number(),
})
export type HostNode = z.infer<typeof hostNode>

export const hostStorage = z.strictObject({
  name: z.string(),
  node: z.string(),
  /** `lvmthin`, `dir`, `zfspool`, `pbs` and so on. */
  type: z.string(),
  available: z.boolean(),
  /** The same one on every node. */
  shared: z.boolean(),
  /** What it takes: `images`, `rootdir`, `iso`, `vztmpl`, `import`, `backup`, `snippets`. */
  content: z.array(z.string()),
  disk: amount,
})
export type HostStorage = z.infer<typeof hostStorage>

/** Everything that machines stand on. */
export const hostsOverview = z.strictObject({
  /** The name of the cluster, if there is one. */
  cluster: z.string().nullable(),
  nodes: z.array(hostNode),
  storages: z.array(hostStorage),
})
export type HostsOverview = z.infer<typeof hostsOverview>

/**
 * Something that can be set, as the host itself describes it. So a newer version brings its new
 * settings along, and nothing is left out.
 */
export interface HostField {
  name: string
  type: 'text' | 'whole' | 'number' | 'switch' | 'choice' | 'parts' | 'list'
  /** In the words of the host, English. */
  text: string
  choices?: string[] | undefined
  min?: number | undefined
  max?: number | undefined
  /** What it is while nobody sets it. */
  otherwise?: string | undefined
  needed: boolean
  /** Is never shown again once it is set. */
  secret: boolean
  /** How often it can be there: `net0`, `net1`. */
  many: boolean
  /** The form it has to have, for example `[order=]\d+`. */
  form?: string | undefined
  /** Of `parts`: `virtio=…,bridge=vmbr0`. */
  parts?: HostField[] | undefined
  /** This part may be written without its name in front. */
  first?: boolean | undefined
  /** What the host itself calls it. */
  title?: string | undefined
  /** Only things of these types have it. Without: all of them. */
  types?: string[] | undefined
}
export const hostField: z.ZodType<HostField> = z.strictObject({
  name: z.string(),
  type: z.enum(['text', 'whole', 'number', 'switch', 'choice', 'parts', 'list']),
  text: z.string(),
  choices: z.array(z.string()).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  otherwise: z.string().optional(),
  needed: z.boolean(),
  secret: z.boolean(),
  many: z.boolean(),
  form: z.string().optional(),
  get parts() {
    return z.array(hostField).optional()
  },
  first: z.boolean().optional(),
  /** What the host itself calls it. */
  title: z.string().optional(),
  /** Only things of these types have it. Without: all of them. */
  types: z.array(z.string()).optional(),
})

/** Everything a host and its cluster keep besides machines, by the name it has with us. */
export const hostListKinds = [
  'network',
  'dns',
  'time',
  'names',
  'node',
  'services',
  'updates',
  'certificates',
  'subscription',
  'disks',
  'pools-zfs',
  'pools-lvm',
  'pools-thin',
  'directories',
  'host-firewall',
  'host-rules',
  'general',
  'storages',
  'pools',
  'members',
  'backup-jobs',
  'replication',
  'cards',
  'usb',
  'folders',
  'processors',
  'metrics',
  'mail',
  'local-mail',
  'gotify',
  'webhooks',
  'routes',
  'users',
  'keys',
  'groups',
  'roles',
  'rights',
  'realms',
  'realm-sync',
  'factors',
  'firewall',
  'rules',
  'rule-groups',
  'group-rules',
  'address-sets',
  'set-addresses',
  'aliases',
  'ha-machines',
  'ha-rules',
  'acme',
  'acme-plugins',
  'zones',
  'nets',
  'subnets',
  'controllers',
  'address-books',
  'name-servers',
] as const
export type HostListKind = (typeof hostListKinds)[number]
/** The same for the firewall of one machine. It belongs to whoever manages the machine. */
export const machineListKinds = [
  'machine-firewall',
  'machine-rules',
  'machine-sets',
  'machine-addresses',
  'machine-aliases',
] as const
export type MachineListKind = (typeof machineListKinds)[number]
export type AnyListKind = HostListKind | MachineListKind

/** What has to be on before a rule of a machine counts. */
export const machineGuard = z.strictObject({
  /** For all hosts together. Null: our key may not see it. */
  everywhere: z.boolean().nullable(),
  here: z.boolean(),
  cards: z.array(z.strictObject({ key: z.string(), guarded: z.boolean() })),
})
export type MachineGuard = z.infer<typeof machineGuard>

/** What can be done with an entry besides changing it. */
export const hostDeeds = ['backup', 'replicate', 'sync', 'test', 'unlock'] as const
export type HostDeed = (typeof hostDeeds)[number]

export const hostEntry = z.strictObject({
  /** Under which the host knows it. The only entry of something that is there once has none. */
  id: z.string(),
  /** As the host writes them. Several values stand on lines of their own. */
  values: z.record(z.string(), z.string()),
  /** Let There Be works with it, so it is not changed here. */
  ours: z.boolean(),
  deed: z.enum(hostDeeds).optional(),
})
export type HostEntry = z.infer<typeof hostEntry>

export const hostList = z.strictObject({
  entries: z.array(hostEntry),
  make: z.array(hostField).nullable(),
  change: z.array(hostField).nullable(),
  remove: z.boolean(),
  /** Which value is the name of a new entry. */
  named: z.string().nullable(),
  /** Where the name has to be typed first. */
  serious: z.strictObject({ make: z.boolean(), remove: z.boolean() }),
  /** The right in Proxmox that our key lacks for changing it. */
  lacks: z.string().nullable(),
  /** Changes that the host has written down, and does only when it is told to. */
  waiting: z.string().nullable(),
})
export type HostList = z.infer<typeof hostList>

/** What a form of a host can offer, where it asks for something that no list has. */
export const hostChoiceKinds = ['cards', 'usb', 'targets', 'macros', 'privileges'] as const
export type HostChoiceKind = (typeof hostChoiceKinds)[number]
export const hostChoice = z.strictObject({
  /** As the host wants to have it. */
  value: z.string(),
  name: z.string(),
  /** Which one of several that are alike, or what it does. */
  text: z.string(),
  /** Where it is, if it is something that one can touch. */
  node: z.string().optional(),
  /** How much room is left on it, in bytes. */
  free: z.number().optional(),
})
export type HostChoice = z.infer<typeof hostChoice>

/** What a host can look for when a storage is added: on another machine, or on its own disks. */
export const hostFindKinds = ['nfs', 'cifs', 'iscsi', 'nvmeof', 'lvm', 'lvmthin', 'zfs'] as const
export type HostFindKind = (typeof hostFindKinds)[number]

export const hostSource = z.strictObject({
  /** The file it stands in, and the how manyth in it. */
  ...{ path: z.string(), index: z.number(), address: z.string() },
  ...{ suites: z.string(), parts: z.string(), enabled: z.boolean() },
  /** `Debian`, `Proxmox`, or nothing for one that Proxmox does not know. */
  origin: z.string(),
  warnings: z.array(z.string()),
  /** Answers only hosts with a subscription. */
  paid: z.boolean(),
})
export type HostSource = z.infer<typeof hostSource>
export const hostSources = z.strictObject({
  digest: z.string(),
  sources: z.array(hostSource),
  /** Those of Proxmox that the host does not have. */
  offers: z.array(z.strictObject({ handle: z.string(), name: z.string(), text: z.string() })),
  problems: z.array(z.string()),
  /** It asks where only a subscription gets in, and has none. So no updates arrive. */
  stuck: z.boolean(),
})
export type HostSources = z.infer<typeof hostSources>

export const hostDiskName = z.string().regex(/^\/dev\/[\w./-]{1,100}$/)
export const hostDiskHealth = z.strictObject({
  /** `PASSED`, `OK`, `FAILED` or `UNKNOWN`. */
  health: z.string(),
  text: z.string(),
  values: z.array(
    z.strictObject({
      ...{ name: z.string(), raw: z.string(), value: z.string(), worst: z.string() },
      ...{ threshold: z.string(), failed: z.boolean() },
    }),
  ),
})
export type HostDiskHealth = z.infer<typeof hostDiskHealth>

/** What is changed on a machine, in the words of the host. */
export const machineChange = z.strictObject({
  id: machineId,
  set: z.record(z.string().regex(/^[a-z][\w-]*$/), z.string().max(20_000)),
  /** Back to what it is without anybody setting it. */
  unset: z.array(z.string().regex(/^[a-z][\w-]*$/)).max(100),
  /** Takes back what waits for the next start. */
  forget: z
    .array(z.string().regex(/^[a-z][\w-]*$/))
    .max(100)
    .optional(),
  /** What the page has shown. If it is another one by now, nothing is changed. */
  digest: z.string().max(100),
})
export type MachineChange = z.infer<typeof machineChange>

/** Something a new machine can begin with. */
export const hostImage = z.strictObject({
  /** For example `local:import/debian-13-genericcloud-amd64.qcow2`. */
  id: z.string(),
  name: z.string(),
  /** `disk`: a system that is ready to run. `disc`: an installer. `template`: for containers. */
  kind: z.enum(['disk', 'disc', 'template']),
  node: z.string(),
  storage: z.string(),
  size: z.number(),
})
export type HostImage = z.infer<typeof hostImage>

export const hostNetwork = z.strictObject({
  name: z.string(),
  node: z.string(),
  /** With its length, for example `192.168.1.10/24`. */
  address: z.string().nullable(),
  gateway: z.string().nullable(),
  text: z.string(),
})
export type HostNetwork = z.infer<typeof hostNetwork>

/** A graphics card in a host, which one of its machines can have for itself. */
export const hostCard = z.strictObject({
  node: z.string(),
  /** Where it sits, for example `0000:01:00`. */
  slot: z.string(),
  /** Empty if the host does not know it, then only its numbers are left, for example `10de:2684`. */
  name: z.string(),
  code: z.string(),
  /** The host can keep it apart from everything else. */
  ready: z.boolean(),
  /** Under which it can be given away. Only root can make this name. */
  mapping: z.string().nullable(),
  /** What would have to go with it, because the host cannot tell them apart. */
  beside: z.array(z.string()),
  machines: z.array(z.strictObject({ id: z.string(), name: z.string() })),
})
export type HostCard = z.infer<typeof hostCard>

/** Containers that the host can fetch from its own list. */
export const hostTemplate = z.strictObject({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  text: z.string(),
  section: z.string(),
})
export type HostTemplate = z.infer<typeof hostTemplate>

const hostName = z.string().regex(/^[a-zA-Z\d]([a-zA-Z\d-]{0,61}[a-zA-Z\d])?$/)
export const hostStorageName = z.string().regex(/^[a-zA-Z][\w.-]{0,99}$/)
/** Also a name in the network, therefore nothing but letters, digits, dots and dashes. */
export const machineName = z.string().regex(/^[a-zA-Z\d]([a-zA-Z\d.-]{0,61}[a-zA-Z\d])?$/)
const hostImageId = z
  .string()
  .regex(/^[\w.-]+:(?:import|iso|vztmpl)\/[^,\s]+$/)
  .max(300)

export const newMachine = z.strictObject({
  /** Decided by the server. */
  id: machineId.optional(),
  name: machineName,
  node: hostName,
  kind: z.enum(machineKinds),
  cores: z.int().min(1).max(512),
  /** In MiB. */
  memory: z.int().min(16).max(8_388_608),
  /** In GiB. */
  disk: z.int().min(1).max(131_072),
  storage: hostStorageName,
  /** What it begins with. A virtual machine can also begin with nothing. */
  image: hostImageId.nullable(),
  network: z.strictObject({
    bridge: z.string().regex(/^[\w.-]{1,40}$/),
    vlan: z.int().min(1).max(4094).nullable(),
    /** With its length, for example `192.168.1.20/24`. Without: the network gives it one. */
    address: z.union([z.cidrv4(), z.cidrv6()]).nullable(),
    gateway: z.union([z.ipv4(), z.ipv6()]).nullable(),
    dns: z.union([z.ipv4(), z.ipv6()]).nullable(),
  }),
  /** Who can sign in. For ready systems and containers. */
  user: z
    .string()
    .regex(/^[a-z_][a-z\d_-]{0,31}$/)
    .optional(),
  keys: z.string().max(20_000).optional(),
  password: z.string().min(5).max(200).optional(),
  /** Starts with the host. */
  always: z.boolean(),
  start: z.boolean(),
  /** Everything else, in the words of the host. */
  more: z.record(z.string().regex(/^[a-z][\w-]*$/), z.string().max(20_000)).optional(),
})
export type NewMachine = z.infer<typeof newMachine>

/** Fetches an image from the internet, straight to the host. */
export const newImage = z.strictObject({
  node: hostName,
  storage: hostStorageName,
  kind: z.enum(['disk', 'disc', 'template']),
  url: z.url({ protocol: /^https?$/ }).max(2000),
  name: z
    .string()
    .regex(/^[\w.-]+$/)
    .max(200),
  checksum: z
    .string()
    .regex(/^(?:[\da-f]{64}|[\da-f]{128})$/i)
    .optional(),
})
export type NewImage = z.infer<typeof newImage>
/** One that somebody brings along. */
export const sentImage = newImage.pick({ node: true, storage: true, kind: true, name: true })
export type SentImage = z.infer<typeof sentImage>

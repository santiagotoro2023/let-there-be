import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'
import { hangUp, serveConsole, type FakeConsole } from './consoles.ts'
import { keepLists } from './lists.ts'

/**
 * A Proxmox VE without machines that need memory (docs/TESTING.md, "Fakes"). It keeps what is done to
 * it. Every sentence and every status in here was recorded from version 9.3.1. The same tests run
 * against it and against the real one in the test lab.
 */

type Json = Record<string, unknown>
type Config = Record<string, string | number>
/** What was asked with. */
type Values = Record<string, string | number | boolean | undefined>
const recorded = (name: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'answers', `${name}.json`), 'utf8'))

/** Of all it describes, only what we use. */
const described = `const apiSchema = ${JSON.stringify(recorded('settings'))}\n;\n`

const inside = recorded('agent') as Record<string, unknown>

const node = 'let-there-be-test'
const pool = 'let-there-be'
const GiB = 1024 ** 3
const seconds = () => Math.floor(Date.now() / 1000)
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

interface Snapshot {
  name: string
  description: string
  snaptime: number
  vmstate: 0 | 1
  parent?: string | undefined
  config: Config
}
export interface FakeMachine {
  id: string
  type: 'qemu' | 'lxc'
  name: string
  status: 'running' | 'stopped'
  isPaused: boolean
  /** Only in this one it may be changed with the key of the tests. */
  pool: string | undefined
  lock: string | undefined
  template: boolean
  startedAt: number
  /** Proxmox wants to start it again once it is off. */
  comesBack?: boolean
  /** The program inside answers, as in the machine that `answers/agent.json` was recorded from. */
  talks?: boolean
  /** From when on its system listens, in milliseconds. */
  awakeAt: number
  config: Config
  /** What waits for the next start. `null`: it will be gone. */
  waiting: Record<string, string | number | null>
  snapshots: Snapshot[]
  /** From 0 to 1. */
  load: { cpu: number; memory: number }
}
interface Task {
  upid: string
  type: string
  id: string
  starttime: number
  endtime: number | undefined
  status: string | undefined
  lines: string[]
  stopped: boolean
}
interface Volume {
  volid: string
  content: string
  format: string
  size: number
  ctime: number
  vmid?: string
  subtype?: string
  notes?: string
  protected?: 1
  /** What was backed up. */
  machine?: FakeMachine
}

export interface FakeProxmox {
  address: URL
  credentials: { token: string; secret: string }
  machines: Map<string, FakeMachine>
  /** Adds one that is there already. */
  add: (machine: Partial<FakeMachine> & Pick<FakeMachine, 'id' | 'name'>) => FakeMachine
  /** Whether the key may do everything, and not only look after what lies in its pool. */
  mayAll: boolean
  /** How long each step of a task takes. */
  slowness: number
  /** What runs inside of a machine, as root. Gives back what it says. Without it, nothing answers there. */
  inside: ((machine: FakeMachine, command: readonly string[]) => string) | undefined
  /** What was written into machines. */
  written: Map<string, Buffer>
  /** Everything it was asked so far. */
  asked: { method: string; path: string; values: Values }[]
  close: () => Promise<void>
}

/** Says no, in the words of the host. */
class No extends Error {
  readonly status: number
  readonly errors: Json | undefined
  constructor(status: number, message: string, errors?: Json) {
    super(message)
    this.status = status
    this.errors = errors
  }
}

const listOf = (value: unknown): string[] =>
  typeof value === 'string' ? value.split(',').filter(Boolean) : []
const isOn = (value: unknown) => value === 1 || value === '1' || value === true
const digestOf = ({ config, waiting }: Pick<FakeMachine, 'config' | 'waiting'>): string =>
  createHash('sha1')
    .update(JSON.stringify([config, waiting]))
    .digest('hex')
const diskKeys = /^(scsi|virtio|sata|ide|mp|rootfs|efidisk|tpmstate)\d*$/
const sizeIn = (disk: unknown): number => Number(/size=(\d+)G/.exec(String(disk))?.[1] ?? 0)

export async function startProxmox(): Promise<FakeProxmox> {
  const machines = new Map<string, FakeMachine>()
  const tasks: Task[] = []
  const volumes: Volume[] = [
    {
      ...{ volid: 'local:import/debian-13-genericcloud-amd64.qcow2', content: 'import' },
      ...{ format: 'qcow2', size: 341835776, ctime: 1798605756 },
    },
    {
      ...{ volid: 'local:vztmpl/debian-13-standard_13.6-1_amd64.tar.zst', content: 'vztmpl' },
      ...{ format: 'tzst', size: 129954319, ctime: 1798606582 },
    },
  ]
  const consoles: FakeConsole[] = []
  const ran: Json[] = []
  let count = 0
  let disks = 0

  const fake: FakeProxmox = {
    address: new URL('http://127.0.0.1'),
    credentials: {
      token: 'let-there-be@pve!tests',
      secret: '00000000-0000-4000-8000-000000000000',
    },
    ...{ machines, slowness: 5, mayAll: false, asked: [] },
    ...{ inside: undefined, written: new Map<string, Buffer>() },
    add: ({ id, name, type = 'qemu', ...more }) => {
      const machine: FakeMachine = {
        ...{ id, name, type, status: 'running', isPaused: false, pool, lock: undefined },
        ...{ template: false, startedAt: seconds(), awakeAt: 0, waiting: {}, snapshots: [] },
        config:
          type === 'qemu'
            ? { cores: 1, memory: '1024', name, scsi0: `local-lvm:vm-${id}-disk-0,size=8G` }
            : {
                cores: 1,
                memory: 512,
                hostname: name,
                rootfs: `local-lvm:vm-${id}-disk-0,size=8G`,
              },
        load: { cpu: 0.03, memory: 0.6 },
        ...more,
      }
      machines.set(id, machine)
      return machine
    },
    close: () => Promise.resolve(),
  }

  const changeable = (id: string, right: string, type: FakeMachine['type']): FakeMachine => {
    const machine = machines.get(id)
    if (machine?.pool !== pool) {
      throw new No(403, `Permission check failed (/vms/${id}, ${right})\n`)
    }
    known(id, type)
    return machine
  }
  const known = (id: string, type: FakeMachine['type']): FakeMachine => {
    const machine = machines.get(id)
    if (machine?.type !== type) {
      const folder = type === 'qemu' ? 'qemu-server' : 'lxc'
      throw new No(500, `Configuration file 'nodes/${node}/${folder}/${id}.conf' does not exist\n`)
    }
    return machine
  }

  /** Something that goes on after the answer. Throwing makes it fail. */
  const begin = (
    type: string,
    id: string,
    work: (say: (line: string) => void, step: () => Promise<void>) => Promise<void> | void,
  ): string => {
    count += 1
    const hex = (value: number) => value.toString(16).toUpperCase().padStart(8, '0')
    const upid = `UPID:${node}:${hex(count)}:${hex(count * 7)}:${hex(seconds())}:${type}:${id}:let-there-be@pve!tests:`
    const task: Task = {
      ...{ upid, type, id, starttime: seconds(), endtime: undefined, status: undefined },
      ...{ lines: [], stopped: false },
    }
    tasks.unshift(task)
    const say = (line: string) => void task.lines.push(line)
    const step = async () => {
      await pause(fake.slowness)
      if (task.stopped) throw new Error('interrupted by signal')
    }
    void (async () => {
      try {
        await step()
        await work(say, step)
        task.status = 'OK'
        say('TASK OK')
      } catch (error) {
        task.status = error instanceof Error ? error.message.trim() : String(error)
        say(`TASK ERROR: ${task.status}`)
      }
      task.endtime = seconds()
    })()
    return upid
  }

  /** What wanted a restart gets its start in a task of its own, also if the restart itself was cut off. */
  const startAgain = (id: string, type: string) => {
    const machine = machines.get(id)
    if (!machine?.comesBack) return
    machine.comesBack = false
    setTimeout(() => {
      begin(type, id, () => {
        start(machine)
      })
    }, 5 * fake.slowness)
  }

  const copy = async (say: (line: string) => void, step: () => Promise<void>, gib = 3) => {
    for (let part = 0; part <= 100; part += 10) {
      const done = ((gib * part) / 100).toFixed(1)
      say(`transferred ${done} GiB of ${gib.toFixed(1)} GiB (${part.toFixed(2)}%)`)
      await step()
    }
  }

  /** `local-lvm:8` and `local-lvm:0,import-from=…` make a new disk, everything else stays. */
  const settle = (id: string, key: string, value: string | number): string | number => {
    const wish = diskKeys.test(key) && /^([\w-]+):(\d+)(?:,(.*))?$/.exec(String(value))
    if (/^[\w-]+:cloudinit$/.test(String(value))) return `local-lvm:vm-${id}-cloudinit,media=cdrom`
    if (key === 'cipassword') return '**********'
    // A card without an address of its own gets one, and keeps it.
    if (/^net\d+$/.test(key) && /^[a-z\d]+,/.test(String(value))) {
      const own = Number(id).toString(16).padStart(4, '0').toUpperCase()
      const address = `BC:24:11:${own.slice(0, 2)}:${own.slice(2)}:0${key.slice(3)}`
      return String(value).replace(',', `=${address},`)
    }
    if (!wish) return value
    const [, storage = '', size = '', rest = ''] = wish
    const more = rest.split(',').filter((part) => part && !part.startsWith('import-from='))
    disks += 1
    const name = `${storage}:vm-${id}-disk-${String(disks)}`
    return [name, ...more, `size=${size === '0' ? '3' : size}G`].join(',')
  }
  const check = (values: Values) => {
    for (const key of ['memory', 'cores', 'swap', 'sockets']) {
      const value = values[key]
      if (value === undefined || /^\d+$/.test(String(value))) continue
      const text =
        key === 'memory'
          ? `invalid format - format error\nmemory.current: type check ('integer') failed - got '${String(value)}'\n`
          : `type check ('integer') failed - got '${String(value)}'`
      throw new No(400, 'Parameter verification failed.\n', { [key]: text })
    }
    if (values.hookscript !== undefined) {
      throw new No(500, 'hookscript: only root can set this\n')
    }
  }
  const notConfig = new Set([
    ...['vmid', 'pool', 'ostemplate', 'restore', 'archive', 'storage', 'force', 'start', 'unique'],
    ...['ssh-public-keys', 'password', 'digest', 'delete', 'revert'],
  ])
  /** Which machine that runs has a device of the host for itself. */
  const holderOf = (mapping: string) =>
    [...machines.values()].find(
      ({ status, config }) =>
        status === 'running' &&
        Object.entries(config).some(
          ([key, value]) =>
            key.startsWith('hostpci') && String(value).includes(`mapping=${mapping}`),
        ),
    )

  const configOf = (id: string, values: Values): Config =>
    Object.fromEntries(
      Object.entries(values)
        .filter(([key]) => !notConfig.has(key))
        .map(([key, value]) => [key, settle(id, key, value as string | number)]),
    )
  const start = (machine: FakeMachine) => {
    for (const [key, value] of Object.entries(machine.waiting)) {
      if (value === null) Reflect.deleteProperty(machine.config, key)
      else machine.config[key] = value
    }
    machine.waiting = {}
    for (const [key, value] of Object.entries(machine.config)) {
      const mapping = key.startsWith('hostpci') && /mapping=([^,]+)/.exec(String(value))?.[1]
      const holder = mapping ? holderOf(mapping) : undefined
      if (holder && holder !== machine) {
        throw new Error(`PCI device '0000:01:00.0' already in use by VMID '${holder.id}'`)
      }
    }
    ;[machine.status, machine.isPaused, machine.startedAt] = ['running', false, seconds()]
    machine.awakeAt = Date.now() + 100 * fake.slowness
  }
  const stop = (machine: FakeMachine) => {
    ;[machine.status, machine.isPaused] = ['stopped', false]
    start({ ...machine, config: machine.config })
    machine.waiting = {}
  }

  const make = (type: FakeMachine['type'], values: Values): string => {
    const id = String(values.vmid)
    const archive = values.archive ?? (isOn(values.restore) ? values.ostemplate : undefined)
    if (machines.has(id) && !isOn(values.force)) {
      throw new No(500, `${type === 'qemu' ? 'VM' : 'CT'} ${id} already exists on node '${node}'\n`)
    }
    if (values.pool !== pool && !machines.has(id)) {
      throw new No(403, 'Permission check failed\n')
    }
    check(values)
    if (archive !== undefined) {
      const from = volumes.find(({ volid }) => volid === archive)?.machine
      if (!from) throw new No(500, `volume '${String(archive)}' does not exist\n`)
      return begin(type === 'qemu' ? 'qmrestore' : 'vzrestore', id, async (say, step) => {
        await copy(say, step)
        const name = String(values.name ?? values.hostname ?? from.name)
        const config = { ...from.config, [type === 'qemu' ? 'name' : 'hostname']: name }
        const old = machines.get(id)
        const made = fake.add({
          id,
          name,
          type,
          config,
          status: 'stopped',
          pool: old?.pool ?? pool,
        })
        if (isOn(values.start)) start(made)
      })
    }
    const name = String(values.name ?? values.hostname ?? `VM${id}`)
    return begin(type === 'qemu' ? 'qmcreate' : 'vzcreate', id, async (say, step) => {
      const made = fake.add({ id, name, type, config: {}, status: 'stopped', lock: 'create' })
      try {
        await copy(say, step)
      } catch (error) {
        // It cleans up after itself.
        machines.delete(id)
        throw error
      }
      made.config = configOf(id, values)
      made.lock = undefined
      if (isOn(values.start)) start(made)
    })
  }

  const listed = (machine: FakeMachine) => {
    const { id, name, status, startedAt, config, load, type } = machine
    const isRunning = status === 'running'
    const maxmem = Number(config.memory ?? 512) * 1024 ** 2
    const disk = Object.entries(config).find(([key]) => key === 'scsi0' || key === 'rootfs')?.[1]
    return {
      ...{ vmid: Number(id), name, status, cpus: Number(config.cores ?? 1), maxmem },
      maxdisk: sizeIn(disk) * GiB,
      cpu: isRunning ? load.cpu : 0,
      mem: isRunning ? Math.round(maxmem * load.memory) : 0,
      disk: type === 'lxc' && isRunning ? Math.round(sizeIn(disk) * GiB * 0.2) : 0,
      uptime: isRunning ? seconds() - startedAt : 0,
      ...(config.tags !== undefined && { tags: config.tags }),
      ...(machine.lock !== undefined && { lock: machine.lock }),
    }
  }

  const history = (machine?: FakeMachine) => {
    const now = Math.floor(seconds() / 60) * 60
    return Array.from({ length: 70 }, (_, i) => {
      const time = now - (69 - i) * 60
      const wave = 0.5 + Math.sin(i / 6) / 4
      if (!machine) {
        const [memtotal, netin, netout] = [8325242880, 9000 * wave, 4000 * wave]
        return { time, cpu: 0.1 * wave, memused: memtotal * 0.4, memtotal, netin, netout }
      }
      // Before it was started nothing was measured.
      if (machine.status !== 'running' || i < 20) return { time }
      const maxmem = Number(machine.config.memory ?? 512) * 1024 ** 2
      return {
        ...{ time, cpu: machine.load.cpu * wave, mem: maxmem * machine.load.memory, maxmem },
        ...{ netin: 2000 * wave, netout: 900 * wave, diskread: 0, diskwrite: 5000 * wave },
      }
    })
  }

  const ofMachine = (
    method: string,
    type: FakeMachine['type'],
    id: string,
    rest: string,
    values: Values,
  ): unknown => {
    const call = `${method} ${rest}`
    const may = (right: string) => changeable(id, right, type)
    const word = type === 'qemu' ? 'qm' : 'vz'
    const machine = method === 'GET' ? known(id, type) : undefined
    if (machine) {
      const { config, waiting, snapshots, status } = machine
      switch (rest) {
        case 'config':
          return { ...config, digest: digestOf(machine) }
        case 'pending':
          return [
            ...[...new Set([...Object.keys(config), ...Object.keys(waiting)])].map((key) => ({
              ...{ key, value: config[key] },
              ...(waiting[key] === null && { delete: 1 }),
              ...(waiting[key] != null && { pending: waiting[key] }),
            })),
            { key: 'digest', value: digestOf(machine) },
          ]
        case 'status/current':
          return {
            ...listed(machine),
            ...(type === 'qemu' && {
              qmpstatus: machine.isPaused ? 'paused' : status,
              ...(isOn(config.agent) && { agent: 1 }),
            }),
          }
        case 'agent/exec-status': {
          // Whoever may not begin anything may not look at it either.
          changeable(id, 'VM.GuestAgent.Unrestricted', type)
          const said = ran[Number(values.pid)]
          if (!said) throw new No(500, `Agent error: PID ${String(values.pid)} does not exist\n`)
          return said
        }
        case 'agent/get-fsinfo':
        case 'agent/get-osinfo':
        case 'agent/network-get-interfaces':
          if (machine.talks && status === 'running') return inside[rest.slice('agent/'.length)]
          throw new No(500, 'QEMU guest agent is not running\n')
        case 'interfaces': {
          if (status !== 'running') return null
          const address = /ip=([\d.]+)/.exec(String(config.net0))?.[1] ?? '172.30.77.50'
          return [
            { name: 'lo', 'ip-addresses': [{ 'ip-address': '127.0.0.1' }], inet: '127.0.0.1/8' },
            { name: 'eth0', 'ip-addresses': [{ 'ip-address': address }], inet: `${address}/24` },
          ]
        }
        case 'snapshot':
          return [
            ...snapshots.map((one) => ({ ...one, config: undefined })),
            {
              ...{ name: 'current', description: 'You are here!', digest: digestOf(machine) },
              ...{ running: status === 'running' ? 1 : 0, parent: snapshots.at(-1)?.name },
            },
          ]
        case 'rrddata':
          return history(machine)
      }
    }
    switch (call) {
      case 'POST agent/exec': {
        const machine = may('VM.GuestAgent.Unrestricted')
        if (!fake.inside) throw new No(500, 'QEMU guest agent is not running\n')
        const command = values.command as unknown as string[]
        try {
          ran.push({ exited: 1, exitcode: 0, 'out-data': fake.inside(machine, command) })
        } catch (error) {
          ran.push({ exited: 1, exitcode: 1, 'err-data': String(error) })
        }
        return { pid: ran.length - 1 }
      }
      case 'POST agent/file-write': {
        may('VM.GuestAgent.Unrestricted')
        const content = String(values.content)
        if (content.length > 60 * 1024) {
          throw new No(400, 'Parameter verification failed.', {
            content: 'value may only be 61440 characters long',
          })
        }
        fake.written.set(`${id}:${String(values.file)}`, Buffer.from(content, 'base64'))
        return null
      }
      case 'POST status/start':
        may('VM.PowerMgmt')
        return begin(`${word}start`, id, () => {
          start(may('VM.PowerMgmt'))
        })
      case 'POST status/shutdown':
      case 'POST status/stop':
        may('VM.PowerMgmt')
        return begin(`${word}${rest.slice(7)}`, id, () => {
          const isLocked = tasks.some(
            (one) => one.id === id && one.type.endsWith('reboot') && one.endtime === undefined,
          )
          if (isLocked) {
            throw new Error(`can't lock file '/var/lock/qemu-server/lock-${id}.conf' - got timeout`)
          }
          stop(may('VM.PowerMgmt'))
          startAgain(id, `${word}start`)
        })
      case 'POST status/reboot':
        may('VM.PowerMgmt')
        return begin(`${word}reboot`, id, async (_say, step) => {
          const one = may('VM.PowerMgmt')
          one.comesBack = true
          while (one.awakeAt > Date.now()) await step()
          stop(one)
          startAgain(id, `${word}start`)
        })
      case 'POST status/reset':
        may('VM.PowerMgmt')
        return begin(`${word}reset`, id, () => {
          start(may('VM.PowerMgmt'))
        })
      case 'POST status/suspend':
        may('VM.PowerMgmt')
        return begin('qmsuspend', id, () => {
          const one = may('VM.PowerMgmt')
          if (isOn(values.todisk)) [one.status, one.lock] = ['stopped', 'suspended']
          else one.isPaused = true
        })
      case 'POST status/resume':
        may('VM.PowerMgmt')
        return begin('qmresume', id, () => {
          may('VM.PowerMgmt').isPaused = false
        })
      case 'PUT config':
      case 'POST config': {
        const one = may('VM.Config.Options')
        if (values.digest !== undefined && values.digest !== digestOf(one)) {
          throw new No(500, 'checksum mismatch (file change by other user?)\n')
        }
        check(values)
        for (const key of listOf(values.revert)) Reflect.deleteProperty(one.waiting, key)
        const wanted = configOf(id, values)
        const isLater = (key: string) =>
          type === 'qemu' &&
          one.status === 'running' &&
          /^(?:cores|sockets|memory|cpu|ostype|scsihw|machine|hostpci\d+)$/.test(key)
        for (const [key, value] of Object.entries(wanted)) {
          if (isLater(key)) one.waiting[key] = value
          else one.config[key] = value
          if (key === 'name' || key === 'hostname') one.name = String(value)
        }
        for (const key of listOf(values.delete)) {
          const disk = one.config[key]
          if (isLater(key)) one.waiting[key] = null
          else Reflect.deleteProperty(one.config, key)
          if (diskKeys.test(key) && disk !== undefined && !String(disk).includes('media=cdrom')) {
            const free = Array.from({ length: 99 }, (_, i) => `unused${String(i)}`)
            const place = free.find((name) => !(name in one.config)) ?? 'unused99'
            one.config[place] = String(disk).split(',')[0] ?? ''
          }
        }
        return method === 'POST' ? begin('qmconfig', id, () => undefined) : null
      }
      case 'PUT resize': {
        may('VM.Config.Disk')
        const key = String(values.disk)
        return begin('resize', id, () => {
          const one = may('VM.Config.Disk')
          const [, plus, size = '0'] = /^(\+?)(\d+)G$/.exec(String(values.size)) ?? []
          const now = sizeIn(one.config[key])
          const next = plus ? now + Number(size) : Number(size)
          if (next < now) throw new Error('shrinking disks is not supported')
          one.config[key] = String(one.config[key]).replace(/size=\d+G/, `size=${String(next)}G`)
        })
      }
      case 'POST move_disk':
      case 'POST move_volume': {
        const key = String(values.disk ?? values.volume)
        may('VM.Config.Disk')
        return begin(`${word}move`, id, async (say, step) => {
          await copy(say, step)
          const one = may('VM.Config.Disk')
          one.config[key] = String(one.config[key]).replace(/^[^:]+/, String(values.storage))
        })
      }
      case 'POST template':
        may('VM.Allocate').template = true
        return type === 'qemu' ? begin('qmtemplate', id, () => undefined) : null
      case 'POST clone': {
        const from = may('VM.Clone')
        const newid = String(values.newid)
        const name = String(values.name ?? values.hostname)
        return begin(`${word}clone`, id, async (say, step) => {
          await copy(say, step)
          const config = { ...from.config, [type === 'qemu' ? 'name' : 'hostname']: name }
          fake.add({ id: newid, name, type, config, status: 'stopped' })
        })
      }
      case 'POST snapshot':
        may('VM.Snapshot')
        return begin(`${word}snapshot`, id, () => {
          const one = may('VM.Snapshot')
          one.snapshots.push({
            ...{ name: String(values.snapname), description: String(values.description ?? '') },
            ...{ snaptime: seconds(), vmstate: isOn(values.vmstate) ? 1 : 0 },
            ...{ parent: one.snapshots.at(-1)?.name, config: { ...one.config } },
          })
        })
      case 'DELETE ': {
        const one = may('VM.Allocate')
        if (one.status === 'running') {
          throw new No(
            500,
            type === 'qemu' ? `VM ${id} is running - destroy failed\n` : `CT ${id} is running\n`,
          )
        }
        return begin(`${word}destroy`, id, () => {
          machines.delete(id)
        })
      }
    }
    const [, name = '', back] = /^snapshot\/([^/]+)(\/rollback)?$/.exec(rest) ?? []
    if (name) {
      const one = may(back ? 'VM.Snapshot.Rollback' : 'VM.Snapshot')
      const found = one.snapshots.find((each) => each.name === name)
      if (!found) throw new No(500, `snapshot '${name}' does not exist\n`)
      return begin(back ? `${word}rollback` : `${word}delsnapshot`, id, () => {
        if (back) {
          one.config = { ...found.config }
          stop(one)
          if (isOn(values.start)) start(one)
        } else one.snapshots = one.snapshots.filter((each) => each !== found)
      })
    }
    throw new No(501, `Method '${method} /nodes/${node}/${type}/${id}/${rest}' not implemented`)
  }

  const lists = keepLists({
    ...{ node, begin },
    refuse: (status, message, errors) => new No(status, message, errors),
    mayAll: () => fake.mayAll,
    has: (type, id) => machines.get(id)?.type === type,
  })

  const shown = ({ upid, type, id, starttime, endtime, status }: Task) => ({
    ...{ upid, node, type, id, user: 'let-there-be@pve', tokenid: 'tests', starttime },
    ...(endtime !== undefined && { endtime, status }),
  })

  const answer = (method: string, path: string, values: Values): unknown => {
    const call = `${method} ${path}`
    switch (call) {
      case 'GET /version':
        return recorded('version')
      case 'GET /cluster/nextid':
        for (let id = 100; ; id += 1) if (!machines.has(String(id))) return String(id)
      case 'GET /cluster/status':
        return recorded('clusterStatus')
      case 'GET /cluster/tasks':
        return tasks.slice(0, 25).map(shown)
      case 'GET /cluster/resources':
        return [
          ...[...machines.values()].map(({ type, id, template, ...one }) => {
            const { cpus: maxcpu, ...all } = listed({ type, id, template, ...one })
            return {
              ...{ id: `${type}/${id}`, type, node, template: template ? 1 : 0, maxcpu, ...all },
              ...(one.pool !== undefined && { pool: one.pool }),
            }
          }),
          {
            ...{ type: 'node', id: `node/${node}`, node, status: 'online', maxcpu: 4, cpu: 0.0252 },
            ...{ mem: 2525818880, maxmem: 8325242880, disk: 5603250176, maxdisk: 36601102336 },
            uptime: 1207,
          },
          {
            ...{ type: 'storage', id: `storage/${node}/local-lvm`, node, storage: 'local-lvm' },
            ...{ status: 'available', plugintype: 'lvmthin', shared: 0, content: 'images,rootdir' },
            ...{ disk: 2218904675, maxdisk: 45562724352 },
          },
          {
            ...{ type: 'storage', id: `storage/${node}/local`, node, storage: 'local' },
            ...{ status: 'available', plugintype: 'dir', shared: 0 },
            ...{ content: 'vztmpl,import,iso,backup', disk: 5603250176, maxdisk: 36601102336 },
          },
          {
            ...{ type: 'network', id: `network/${node}/zone/localnetwork`, node, status: 'ok' },
            ...{ network: 'localnetwork', 'network-type': 'zone' },
          },
        ]
    }
    const inside = path.startsWith(`/nodes/${node}/`) ? path.slice(`/nodes/${node}/`.length) : ''
    const [, vmid, proxy] = /^(?:(?:qemu|lxc)\/(\d+)\/)?(vncproxy|termproxy)$/.exec(inside) ?? []
    if (proxy !== undefined && method === 'POST') {
      // The key of the tests may not do everything on the host.
      if (vmid === undefined)
        throw new No(403, `Permission check failed (/nodes/${node}, Sys.Console)\n`)
      const name = machines.get(vmid)?.name
      if (name === undefined) throw new No(500, `Configuration file for ${vmid} does not exist\n`)
      count += 1
      const own = {
        ...{ port: String(5900 + count), ticket: `PVEVNC:${String(count)}::ticket==` },
        user: fake.credentials.token,
      }
      consoles.push({ kind: proxy === 'vncproxy' ? 'vnc' : 'term', name, ...own })
      return { ...own, upid: 'UPID:', ...(proxy === 'vncproxy' && { cert: '', password: 'once' }) }
    }
    const [, type, id, rest = ''] = /^(qemu|lxc)(?:\/(\d+))?(?:\/(.*))?$/.exec(inside) ?? []
    if (type === 'qemu' || type === 'lxc') {
      if (id !== undefined) return ofMachine(method, type, id, rest, values)
      if (method === 'POST') return make(type, values)
      return [...machines.values()].filter((one) => one.type === type).map(listed)
    }
    const [, upid = '', part] = /^tasks\/(UPID:[^/]+)(?:\/(status|log))?$/.exec(inside) ?? []
    if (upid) {
      const task = tasks.find((one) => one.upid === upid)
      if (!task) throw new No(500, 'no such task\n')
      if (method === 'DELETE') {
        task.stopped = true
        return null
      }
      const isOver = task.endtime !== undefined
      if (part === 'status') {
        const status = isOver ? 'stopped' : 'running'
        return { ...shown(task), status, ...(isOver && { exitstatus: task.status }) }
      }
      const from = Number(values.start ?? 0)
      const lines = task.lines.map((t, i) => ({ n: i + 1, t }))
      return lines.slice(from, from + Number(values.limit ?? 50))
    }
    const [, storage = '', volid] = /^storage\/([^/]+)\/content(?:\/(.+))?$/.exec(inside) ?? []
    if (storage) {
      const found = volumes.find((one) => one.volid === volid)
      if (volid !== undefined && !found) throw new No(500, `volume '${volid}' does not exist\n`)
      if (!found) {
        return volumes
          .filter(
            (one) =>
              one.volid.startsWith(`${storage}:`) &&
              (values.content === undefined || one.content === values.content) &&
              (values.vmid === undefined || one.vmid === values.vmid),
          )
          .map((one) => ({
            ...{ ...one, machine: undefined },
            ...(one.vmid !== undefined && { vmid: Number(one.vmid) }),
          }))
      }
      if (method === 'DELETE') {
        return begin('imgdel', `${found.vmid ?? ''}@${storage}`, () => {
          if (found.protected) throw new Error('protected')
          volumes.splice(volumes.indexOf(found), 1)
        })
      }
      if (values.notes !== undefined) found.notes = String(values.notes)
      if (values.protected !== undefined) {
        if (isOn(values.protected)) found.protected = 1
        else delete found.protected
      }
      return null
    }
    const [, place] = /^storage\/([^/]+)\/download-url$/.exec(inside) ?? []
    if (place !== undefined) {
      const filename = String(values.filename)
      return begin('download', filename, async (say, step) => {
        say(`downloading ${String(values.url)} to /var/lib/vz/${filename}`)
        await copy(say, step, 1)
        volumes.push({
          ...{ volid: `${place}:${String(values.content)}/${filename}`, ctime: seconds() },
          ...{ content: String(values.content), format: 'iso', size: GiB },
        })
      })
    }
    const [, service] = /^services\/([^/]+)\/(?:start|stop|restart|reload)$/.exec(inside) ?? []
    if (
      service !== undefined ||
      ['POST apt/update', 'POST status', 'POST disks/initgpt'].includes(`${method} ${inside}`)
    ) {
      if (!fake.mayAll) throw new No(403, `Permission check failed (/nodes/${node}, Sys.Modify)\n`)
      if (inside === 'status') return null
      return begin(
        service !== undefined
          ? 'srvrestart'
          : inside === 'disks/initgpt'
            ? 'diskinit'
            : 'aptupdate',
        service ?? '',
        () => undefined,
      )
    }
    switch (`${method} ${inside}`) {
      case 'GET status':
        return recorded('node')
      case 'GET disks/smart':
        return { health: 'OK', type: 'text', text: 'Current Drive Temperature:     0 C\n\n' }
      case 'GET hardware/pci':
        return recorded('devices')
      case 'GET rrddata':
        return history()
      case 'GET tasks':
        return tasks
          .filter(({ id: of, endtime }) => {
            const isWanted = values.vmid === undefined || of === values.vmid
            return isWanted && (values.source !== 'active' || endtime === undefined)
          })
          .slice(0, Number(values.limit ?? 50))
          .map(shown)
      case 'GET aplinfo':
        return recorded('templates')
      case 'POST aplinfo': {
        const template = String(values.template)
        return begin('download', template, async (say, step) => {
          await copy(say, step, 1)
          volumes.push({
            ...{ volid: `${String(values.storage)}:vztmpl/${template}`, content: 'vztmpl' },
            ...{ format: 'tzst', size: 129954319, ctime: seconds() },
          })
        })
      }
      case 'POST vzdump': {
        const listed = (value: unknown) => (typeof value === 'string' ? value.split(',') : [])
        const chosen = isOn(values.all)
          ? [...machines.values()].filter(({ id }) => !listed(values.exclude).includes(id))
          : listed(values.vmid).flatMap((id) => machines.get(id) ?? [])
        const foreign = chosen.find((machine) => !fake.mayAll && machine.pool !== pool)
        if (foreign) {
          throw new No(403, `Permission check failed (/vms/${foreign.id}, VM.Backup)\n`)
        }
        return begin(
          'vzdump',
          chosen.length === 1 ? String(values.vmid) : '',
          async (say, step) => {
            for (const machine of chosen) {
              const { id: vmid } = machine
              say(`INFO: Starting Backup of VM ${vmid} (${machine.type})`)
              machine.lock = 'backup'
              try {
                await copy(say, step)
              } finally {
                machine.lock = undefined
              }
              const at = new Date()
                .toISOString()
                .slice(0, 19)
                .replaceAll('-', '_')
                .replace('T', '-')
              const [subtype, format] =
                machine.type === 'qemu' ? ['qemu', 'vma.zst'] : ['lxc', 'tar.zst']
              count += 1
              volumes.push({
                volid: `${String(values.storage)}:backup/vzdump-${subtype}-${vmid}-${at.replaceAll(':', '_')}-${String(count)}.${format}`,
                ...{ content: 'backup', subtype, format, vmid, size: 358288931, ctime: seconds() },
                notes: String(values['notes-template'] ?? '').replaceAll(
                  '{{guestname}}',
                  machine.name,
                ),
                ...(isOn(values.protected) && { protected: 1 as const }),
                machine: structuredClone(machine),
              })
            }
            say('INFO: Backup job finished successfully')
          },
        )
      }
    }
    throw new No(501, `Method '${method} ${path}' not implemented`)
  }

  /** The values stand before the file. It writes over whatever has the same name. */
  const arrive = (storage: string, type: string, whole: Buffer) => {
    const boundary = /boundary=(\S+)$/.exec(type)?.[1] ?? ''
    const start = whole.indexOf('\r\n\r\n', whole.indexOf('; filename="')) + 4
    const end = whole.lastIndexOf(`\r\n--${boundary}--`)
    const head = whole.subarray(0, start).toString()
    const content = /name="content"\r\n\r\n(.*?)\r\n/.exec(head)?.[1] ?? ''
    const filename = /name="filename"; filename="([^"]+)"/.exec(head)?.[1] ?? ''
    if (!boundary || !content || !filename || end < 0) throw new No(500, 'upload failed\n')
    return begin('imgcopy', '', (say) => {
      say(`target file: /var/lib/vz/${content}/${filename}`)
      const volid = `${storage}:${content}/${filename}`
      const old = volumes.findIndex((one) => one.volid === volid)
      if (old >= 0) volumes.splice(old, 1)
      volumes.push({
        ...{ volid, ctime: seconds(), content, format: filename.split('.').at(-1) ?? '' },
        size: end - start,
      })
    })
  }

  const handle = async (request: IncomingMessage, reply: ServerResponse) => {
    const url = new URL(request.url ?? '/', 'http://proxmox')
    const method = request.method ?? 'GET'
    const send = (status: number, body: Json) => {
      // The journal comes straight from a program of the host, which packs it without being asked.
      if (status === 200 && url.pathname.endsWith('/journal')) {
        const packed = { 'content-type': 'application/json', 'content-encoding': 'gzip' }
        reply.writeHead(200, packed).end(gzipSync(JSON.stringify(body)))
        return
      }
      reply.writeHead(status, { 'content-type': 'application/json;charset=UTF-8' })
      reply.end(JSON.stringify(body))
    }
    // Its own help pages. Nobody has to sign in for them.
    if (url.pathname === '/pve-docs/api-viewer/apidoc.js') {
      reply.writeHead(200, { 'content-type': 'application/javascript' }).end(described)
      return
    }
    const parts: Buffer[] = []
    for await (const part of request) parts.push(part as Buffer)
    const whole = Buffer.concat(parts)
    const upload = /\/storage\/([^/]+)\/upload$/.exec(url.pathname)?.[1]
    if (upload !== undefined && method === 'POST') {
      try {
        send(200, { data: arrive(upload, String(request.headers['content-type']), whole) })
      } catch (error) {
        if (!(error instanceof No)) throw error
        send(error.status, { data: null, message: error.message })
      }
      return
    }
    const text = whole.toString()
    const values = {
      ...Object.fromEntries(url.searchParams),
      ...(text && (JSON.parse(text) as Values)),
    }
    const raw = url.pathname.replace(/^\/api2\/json/, '')
    const path = decodeURIComponent(raw)
    fake.asked.push({ method, path, values })
    const { token, secret } = fake.credentials
    if (request.headers.authorization !== `PVEAPIToken=${token}=${secret}`) {
      // Without a word: what is wrong stands in the first line only.
      reply.writeHead(401).end()
      return
    }
    try {
      const kept = lists(method, raw, values)
      send(
        200,
        kept ? { ...kept, data: await kept.data } : { data: answer(method, path, values) ?? null },
      )
    } catch (error) {
      if (!(error instanceof No)) throw error
      const { status, message, errors } = error
      send(status, { data: null, message, ...(errors && { errors }) })
    }
  }

  const server = createServer((request, reply) => {
    void handle(request, reply).catch((error: unknown) => {
      reply.destroy(error instanceof Error ? error : undefined)
    })
  })
  server.on('upgrade', (request: IncomingMessage, socket, head: Buffer) => {
    const { searchParams } = new URL(request.url ?? '/', 'http://proxmox')
    const { token, secret } = fake.credentials
    const at = consoles.findIndex(
      ({ port, ticket }) =>
        port === searchParams.get('port') && ticket === searchParams.get('vncticket'),
    )
    // Each one is for one visitor.
    const [found] = at === -1 ? [] : consoles.splice(at, 1)
    if (!found || request.headers.authorization !== `PVEAPIToken=${token}=${secret}`) {
      socket.end('HTTP/1.1 401 permission denied\r\n\r\n')
      return
    }
    serveConsole(found, request, socket, head)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  fake.address = new URL(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`)
  fake.close = () =>
    new Promise((resolve) => {
      server.closeAllConnections()
      hangUp()
      server.close(() => {
        resolve()
      })
    })
  return fake
}

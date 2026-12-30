import { setTimeout as pause } from 'node:timers/promises'
import {
  agentReport,
  newPlace,
  type AgentModule,
  type HostImage,
  type NewPlace,
} from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Listener } from '../connectors/contract.ts'
import { tasks } from '../db/schema.ts'
import { Problem } from '../problem.ts'
import type { Apps } from './apps.ts'
import type { Core } from './core.ts'
import type { Hosts } from './hosts.ts'
import { isTaken } from './neighbours.ts'
import { makeKey, openShell, type OpenShell, type Shell } from './shell.ts'
import type { StepContext, TaskKind } from './tasks.ts'
import { places } from './vault.ts'

const user = 'debian'
/**
 * A small system from its maker, ready to run. The address always leads to the latest build. The smaller
 * one has nothing that could drive a graphics card.
 */
const systemFor = ({ card }: NewPlace) => {
  const file = `debian-13-${card ? 'generic' : 'genericcloud'}-amd64.qcow2`
  return { file, url: `https://cloud.debian.org/images/cloud/trixie/latest/${file}` }
}
/** Lean (D71): a VPN moves packets and keeps nothing. Models are large, and are read into memory whole. */
const sizes = {
  wireguard: { cores: 1, memory: 512, disk: 4 },
  nginx: { cores: 1, memory: 1024, disk: 10 },
  ollama: { cores: 4, memory: 8192, disk: 64 },
} satisfies Record<AgentModule, object>
/** The first start of such a system takes a minute, on an old disk longer. */
const patienceMs = 6 * 60_000

const input = newPlace.extend({
  /** Of a key that gets into this one machine until it is ready. */
  sealed: z.string(),
  open: z.string(),
})
export type PlaceInput = z.infer<typeof input>
type Context = StepContext<PlaceInput>

const sealedAs = places.task('host', 'place', 'key')

export function placeInput(core: Core, wish: NewPlace): PlaceInput {
  const { secret, open } = makeKey('let-there-be')
  return { ...wish, sealed: core.vault.seal(secret, ...sealedAs).toString('base64'), open }
}

/**
 * Makes a machine on a connected host, puts our agent on it and connects that. Taken back, the machine is
 * gone again.
 */
export const placeAgent = (
  apps: Apps,
  hosts: Hosts,
  {
    open = openShell,
    taken = isTaken,
    every = 3000,
  }: {
    open?: OpenShell
    taken?: (address: string) => Promise<boolean>
    every?: number
  } = {},
): TaskKind<PlaceInput> => {
  const deedOf = (host: string, id: string) => {
    const reached = apps.reach(host)
    const found = reached?.connector.actions?.find((one) => one.id === id)
    if (!reached || !found) throw new Problem('not_found')
    return { found, context: reached.context }
  }
  const act = async (host: string, id: string, wish: object, signal: AbortSignal, on: Listener) => {
    const { found, context } = deedOf(host, id)
    const begun = await found.run(context(signal), wish, on)
    if (typeof begun === 'string') await found.follow?.(context(signal), begun, on)
  }
  const wishOf = ({ results, input: now }: Context) => ({
    ...{ name: now.name, node: now.node, kind: 'vm', storage: now.storage },
    ...(now.size ?? sizes[now.module]),
    ...(typeof results.number === 'string' && { id: results.number }),
    image: results.image,
    network: {
      ...{ bridge: now.bridge, vlan: null, address: now.address },
      // The same as the host has. A router does not always do this.
      ...{ gateway: now.gateway, dns: null },
    },
    ...{ user, keys: now.open, always: true },
    // A card can only come while it is off.
    start: !now.card,
  })
  const bare = ({ input: { address } }: Context) => address.split('/')[0] ?? ''

  return {
    id: 'host.place',
    input,
    thing: ({ name }) => name,
    // The new machine is what somebody looks after from here on, not the way it came about.
    lasting: true,
    lock: ({ address }) => `place:${address}`,
    steps: [
      {
        id: 'image',
        run: async ({ input: place, signal, ...listener }) => {
          const { host, node, storage } = place
          const system = systemFor(place)
          const reached = apps.reach(host)
          const read = reached?.connector.reads?.find(({ id }) => id === 'images')
          const overview = reached?.connector.reads?.find(({ id }) => id === 'hosts')
          if (!reached || !read || !overview) throw new Problem('not_found')
          const find = async () => {
            const { images } = (await read.run(reached.context(signal), {})) as {
              images: HostImage[]
            }
            return images.find((one) => one.node === node && one.name.endsWith(system.file))?.id
          }
          const there = await find()
          if (there !== undefined) return there
          const { storages } = (await overview.run(reached.context(signal), {})) as {
            storages: { name: string; node: string; available: boolean; content: string[] }[]
          }
          const takes = storages.filter(
            (one) => one.node === node && one.available && one.content.includes('import'),
          )
          const at = takes.find(({ name }) => name === storage) ?? takes[0]
          if (!at) throw new Problem('conflict', { detail: 'no_image_storage' })
          const wish = { node, storage: at.name, kind: 'disk', url: system.url, name: system.file }
          await act(host, 'image.fetch', wish, signal, listener)
          const fetched = await find()
          if (fetched === undefined) throw new Problem('not_found')
          return fetched
        },
      },
      {
        id: 'number',
        run: async (context) => {
          // Two machines with one address would both be away now and then, and nobody would know why.
          if (await taken(bare(context))) throw new Problem('conflict', { detail: 'address_used' })
          const { input: now, signal } = context
          const { found, context: reach } = deedOf(now.host, 'machine.make')
          const wish = await found.prepare?.(reach(signal), wishOf(context))
          return (wish as { id: string } | undefined)?.id
        },
      },
      {
        id: 'machine',
        run: async (context) => {
          const { input: now, signal, say, measure } = context
          await act(now.host, 'machine.make', wishOf(context), signal, { say, measure })
          if (!now.card) return
          const id = context.results.number
          await act(now.host, 'machine.card', { id, card: now.card }, signal, { say, measure })
          await act(now.host, 'machine.start', { id }, signal, { say, measure })
        },
        undo: async (context) => {
          if (typeof context.results.number !== 'string') return
          const { found, context: reach } = deedOf(context.input.host, 'machine.make')
          await found.undo?.(reach(context.signal), wishOf(context))
        },
      },
      {
        id: 'agent',
        run: async (context) => {
          const { core, input: now, signal, say, taskId } = context
          const key = core.vault.open(Buffer.from(now.sealed, 'base64'), ...sealedAs)
          const shell = await open({ address: bare(context), user, key, signal })
          try {
            await ready(shell, signal, every)
            const arch = (await shell.run('uname -m')).trim() === 'aarch64' ? 'arm64' : 'amd64'
            const report = '/run/let-there-be-report'
            const { program, script } = hosts.agentFor(now.module, arch, {
              ...{ report_to: report, program: '/tmp/let-there-be-agent' },
              ...{ asked: 'yes', own: 'yes' },
            })
            await shell.run('cat > /tmp/let-there-be-agent', { input: program })
            await shell.run('cat > /tmp/let-there-be-install', { input: script })
            try {
              await shell.run('sudo bash /tmp/let-there-be-install </dev/null 2>&1', { say })
            } catch (error) {
              // What it said stands in the log of this job.
              throw new Problem('refused', { detail: 'install_failed' }, { cause: error })
            }
            const told = agentReport.parse(JSON.parse(await shell.run(`sudo cat ${report}`)))
            await restarted(shell, signal, every)
            const row = core.db.query.tasks.findFirst({
              where: (all, { eq }) => eq(all.id, taskId),
            })
            const app = await hosts.adoptAgent(told, row.sync()?.userId ?? null, {
              ...{ host: now.host, id: z.string().parse(context.results.number) },
            })
            // From here on only the agent is used, and nobody can come in by this way again.
            await shell.run(
              `sudo rm -f ${report} /tmp/let-there-be-agent /tmp/let-there-be-install && rm -f ~/.ssh/authorized_keys`,
            )
            // Its other half stays in the settings of the machine, where it is of no use without this one.
            const spent: PlaceInput = { ...now, sealed: '' }
            core.db.update(tasks).set({ input: spent }).where(eq(tasks.id, taskId)).run()
            return app
          } finally {
            await shell.close()
          }
        },
      },
    ],
  }
}

/** What drives a graphics card is there only after a new start. */
async function restarted(shell: Shell, signal: AbortSignal, every: number) {
  const asks = 'if [ -e /run/let-there-be-restart ]; then cat /proc/sys/kernel/random/boot_id; fi'
  const before = (await shell.run(asks)).trim()
  if (!before) return
  // It hangs up while it answers.
  await shell.run('sudo systemctl reboot').catch(() => undefined)
  const end = Date.now() + patienceMs
  for (;;) {
    const now = await shell.run('cat /proc/sys/kernel/random/boot_id').catch(() => before)
    if (now.trim() !== before) return
    signal.throwIfAborted()
    if (Date.now() > end) throw new Problem('timeout', { detail: 'machine' })
    await pause(every, undefined, { signal })
  }
}

async function ready(shell: Shell, signal: AbortSignal, every: number) {
  const end = Date.now() + patienceMs
  for (;;) {
    try {
      // It says 2 when it is done with warnings, and that is done as well.
      await shell.run('cloud-init status --wait >/dev/null; [ $? -ne 1 ]')
      return
    } catch (error) {
      signal.throwIfAborted()
      if (Date.now() > end) throw new Problem('timeout', { detail: 'machine' }, { cause: error })
      await pause(every, undefined, { signal })
    }
  }
}

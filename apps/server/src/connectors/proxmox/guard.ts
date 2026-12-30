import type { MachineGuard } from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import { ask, askWhole, nothing, path, quiet, followTask, upid } from './api.ts'
import { taskLines } from './answers.ts'
import { find, type Context } from './machines.ts'

/**
 * The firewall of one machine. Its rules and sets are lists like those of a host (lists.ts). Here
 * is what makes them count: the firewall has to be on for all hosts, for the machine, and for each
 * of its network cards.
 */
const switchOf = z.object({ enable: z.coerce.number().default(0) })
const isCard = (key: string) => /^net\d+$/.test(key)
const isGuarded = (card: string) => card.split(',').includes('firewall=1')

const cardsOf = async (context: Context, base: string) => {
  const config = await ask(
    context,
    { path: `${base}/config` },
    z.record(z.string(), z.unknown()).and(z.object({ digest: z.string().optional() })),
  )
  const cards = Object.entries(config).flatMap(([key, value]) =>
    isCard(key) && typeof value === 'string' ? [{ key, value }] : [],
  )
  return { cards, digest: config.digest }
}

export async function readGuard(context: Context, id: string): Promise<MachineGuard> {
  const { base } = await find(context, id)
  const [everywhere, here, { cards }] = await Promise.all([
    // Whoever may see only machines still sees the rest.
    ask(context, { path: '/cluster/firewall/options' }, switchOf).catch((error: unknown) => {
      if (error instanceof Problem && error.body.code === 'refused') return undefined
      throw error
    }),
    ask(context, { path: `${base}/firewall/options` }, switchOf),
    cardsOf(context, base),
  ])
  return {
    everywhere: everywhere ? everywhere.enable > 0 : null,
    here: here.enable > 0,
    cards: cards.map(({ key, value }) => ({ key, guarded: isGuarded(value) })),
  }
}

/** On means for every card. Off leaves the cards as they are: then nothing asks them any more. */
export async function switchGuard(context: Context, id: string, on: boolean): Promise<void> {
  const { base, type } = await find(context, id)
  if (on) {
    const { cards, digest } = await cardsOf(context, base)
    const open = cards.filter(({ value }) => !isGuarded(value))
    if (open.length > 0) {
      const values = {
        ...Object.fromEntries(
          open.map(({ key, value }) => {
            const rest = value.split(',').filter((part) => !part.startsWith('firewall='))
            return [key, [...rest, 'firewall=1'].join(',')]
          }),
        ),
        digest,
      }
      const call = { path: `${base}/config`, values }
      if (type === 'lxc') await ask(context, { ...call, method: 'PUT' }, nothing)
      else {
        const task = await ask(context, { ...call, method: 'POST' }, upid.nullable())
        if (task) await followTask(context, task, quiet)
      }
    }
  }
  await ask(
    context,
    { method: 'PUT', path: `${base}/firewall/options`, values: { enable: on } },
    nothing,
  )
}

const most = 500
/** The end of a log that the host gives only from its beginning. */
async function endOf(context: Context, from: string): Promise<string[]> {
  const { total } = await askWhole(context, { path: from, values: { limit: 1 } }, taskLines)
  const start = Math.max(0, (total ?? 0) - most)
  const lines = await ask(context, { path: from, values: { start, limit: most } }, taskLines)
  const said = lines.map(({ t }) => t)
  // Proxmox never leaves a log empty, it writes that it is.
  const isEmpty = said.length === 1 && /^(?:no content|unable to open file)/.test(said[0] ?? '')
  return isEmpty ? [] : said
}

/** What the firewall has let in or kept out, as far as a rule says that it is written down. */
export const readGuardLog = async (context: Context, id: string): Promise<string[]> =>
  endOf(context, `${(await find(context, id)).base}/firewall/log`)

export async function readHostLog(
  context: Context,
  { node, of }: { node: string; of: 'system' | 'firewall' },
): Promise<string[]> {
  if (of === 'firewall') return endOf(context, path`/nodes/${node}/firewall/log`)
  const call = { path: path`/nodes/${node}/journal`, values: { lastentries: most } }
  const lines = await ask(context, call, z.array(z.string()))
  // The first and the last one say where the journal goes on.
  return lines.filter((line) => !/^s=[\da-f]+;/.test(line))
}

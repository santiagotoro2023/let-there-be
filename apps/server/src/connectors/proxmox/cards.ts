import type { HostCard } from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
import * as answers from './answers.ts'
import { ask, begin, nothing, path } from './api.ts'
import { find, listMachines, readHosts, type Context } from './machines.ts'

/** The devices of a node. `0x03…` are those that draw, or could. */
const devices = z.array(
  z.object({
    id: z.string(),
    class: z.string(),
    vendor: z.string(),
    device: z.string(),
    vendor_name: z.string().optional(),
    device_name: z.string().optional(),
    /** `-1` as long as the host keeps nothing apart. */
    iommugroup: z.number(),
  }),
)
const mappings = z.array(
  z.object({
    id: z.string(),
    map: z.array(z.string()).default([]),
    checks: z.array(z.object({ severity: z.string() })).default([]),
  }),
)
const settings = z.record(z.string(), z.union([z.string(), z.number()]))

/** `0000:01:00.1` is a part of what sits in `0000:01:00`, and only the whole can be given away. */
const slotOf = (id: string) => id.replace(/\.\d+$/, '')
const partsOf = (value: string) =>
  new Map(
    value.split(',').map((part): [string, string] => {
      const [key = '', ...rest] = part.split('=')
      return [key, rest.join('=')]
    }),
  )
type Device = z.infer<typeof devices>[number]
const nameOf = (one: Device) => [one.vendor_name, one.device_name].filter(Boolean).join(' ')
const codeOf = ({ vendor, device }: Device) => [vendor, device].join(':').replaceAll('0x', '')

const isCard = (key: string) => /^hostpci\d+$/.test(key)
const cardIn = (value: unknown) => partsOf(String(value)).get('mapping')

/** Whether something in it belongs to the host itself, so that its memory cannot be written down. */
export async function holdsDevice(context: Context, id: string): Promise<boolean> {
  const { base, type } = await find(context, id)
  if (type === 'lxc') return false
  return Object.keys(await ask(context, { path: `${base}/config` }, settings)).some(isCard)
}

/** The graphics cards of all nodes that answer, and which machine has which one. */
export async function readCards(context: Context): Promise<HostCard[]> {
  const { nodes } = await readHosts(context)
  const online = nodes.filter((one) => one.online).map(({ name }) => name)
  const found = await Promise.all(
    online.map(async (node) => {
      const [all, known] = await Promise.all([
        ask(context, { path: path`/nodes/${node}/hardware/pci` }, devices),
        // Older versions have no such list, and without it only root can give a card away.
        ask(
          context,
          { path: '/cluster/mapping/pci', values: { 'check-node': node } },
          mappings,
        ).catch(() => []),
      ])
      const cards = all.filter((one) => one.class.startsWith('0x03'))
      return [...new Set(cards.map(({ id }) => slotOf(id)))].flatMap((slot): HostCard[] => {
        const first = cards.find(({ id }) => slotOf(id) === slot)
        if (!first) return []
        const mapping = known.find(
          ({ map, checks }) =>
            !checks.some(({ severity }) => severity === 'error') &&
            map.some((one) => {
              const parts = partsOf(one)
              return parts.get('node') === node && parts.get('path') === slot
            }),
        )
        return [
          {
            ...{ node, slot, name: nameOf(first), code: codeOf(first) },
            ready: first.iommugroup >= 0,
            mapping: mapping?.id ?? null,
            beside: all
              .filter((one) => slotOf(one.id) !== slot && one.iommugroup === first.iommugroup)
              .filter(() => first.iommugroup >= 0)
              .map((one) => nameOf(one) || codeOf(one)),
            machines: [],
          },
        ]
      })
    }),
  )
  const cards = found.flat()
  if (!cards.some(({ mapping }) => mapping !== null)) return cards
  const machines = (await listMachines(context)).filter(({ kind }) => kind === 'vm')
  await Promise.all(
    machines.map(async ({ id, name, node }) => {
      const call = { path: path`/nodes/${node}/qemu/${id}/config` }
      // One that has just gone has no card either.
      const config = await ask(context, call, settings).catch(() => ({}))
      const held = Object.entries(config)
        .filter(([key]) => isCard(key))
        .map(([, value]) => cardIn(value))
      for (const card of cards) {
        if (card.node === node && card.mapping !== null && held.includes(card.mapping)) {
          card.machines.push({ id, name })
        }
      }
    }),
  )
  return cards
}

/**
 * Gives a machine this card, or with `null` takes away the one it has. One that runs is started again,
 * because a card cannot come or go while it does.
 */
export async function giveCard(
  context: Context,
  { id, card }: { id: string; card: string | null },
): Promise<string | undefined> {
  const { base, type, node } = await find(context, id)
  if (type === 'lxc') throw new Problem('invalid', { detail: 'container' })
  const [cards, config, { status }] = await Promise.all([
    readCards(context),
    ask(context, { path: `${base}/config` }, settings),
    ask(context, { path: `${base}/status/current` }, answers.machineStatus),
  ])
  const ours = cards.filter((one) => one.node === node && one.mapping !== null)
  const held = Object.keys(config).filter(
    (key) => isCard(key) && ours.some(({ mapping }) => mapping === cardIn(config[key])),
  )
  const values: Record<string, string> = {}
  if (card === null) {
    if (held.length === 0) return undefined
    values.delete = held.join(',')
  } else {
    const wanted = ours.find(({ mapping }) => mapping === card)
    if (!wanted?.ready || wanted.beside.length > 0)
      throw new Problem('conflict', { detail: 'card' })
    const other = wanted.machines.find((one) => one.id !== id)
    if (other) throw new Problem('conflict', { detail: 'card_taken' })
    const free = Array.from({ length: 16 }, (_, at) => `hostpci${String(at)}`)
    const key = held[0] ?? free.find((one) => !(one in config))
    if (!key) throw new Problem('conflict', { detail: 'card' })
    // Only this kind of machine has the faster slots.
    const isModern = String(config.machine).includes('q35')
    values[key] = `mapping=${card}${isModern ? ',pcie=1' : ''}`
    if (held.length > 1) values.delete = held.slice(1).join(',')
  }
  const { digest } = config
  const call = { method: 'PUT', path: `${base}/config`, values: { ...values, digest } } as const
  await ask(context, call, nothing)
  if (status !== 'running') return undefined
  return begin(context, { path: `${base}/status/reboot`, values: { timeout: 300 } })
}

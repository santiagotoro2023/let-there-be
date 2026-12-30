import type { HostChoice, HostChoiceKind } from '@let-there-be/shared'
import { z } from 'zod'
import { ask, path } from './api.ts'
import { readHosts, type Context } from './machines.ts'

/** What a host can offer where a form asks for something that is not in one of its lists. */

const parts = (values: Record<string, string | number | undefined>) =>
  Object.entries(values)
    .flatMap(([name, value]) => (value === undefined ? [] : [`${name}=${String(value)}`]))
    .join(',')
const plain = (code: string) => code.replace(/^0x/, '')

const pciDevices = z.array(
  z.object({
    ...{ id: z.string(), vendor: z.string(), device: z.string(), iommugroup: z.number() },
    ...{ vendor_name: z.string().optional(), device_name: z.string().optional() },
    ...{ subsystem_vendor: z.string().optional(), subsystem_device: z.string().optional() },
  }),
)
async function pciOf(context: Context, node: string): Promise<HostChoice[]> {
  const all = await ask(context, { path: path`/nodes/${node}/hardware/pci` }, pciDevices)
  return all.map((one) => {
    const { subsystem_vendor: maker, subsystem_device: model } = one
    const code = [one.vendor, one.device].map(plain).join(':')
    const value = {
      ...{ node, path: one.id, id: code },
      // Without a group the host keeps nothing apart yet.
      iommugroup: one.iommugroup >= 0 ? one.iommugroup : undefined,
      'subsystem-id': maker && model ? [maker, model].map(plain).join(':') : undefined,
    }
    const name = [one.vendor_name, one.device_name].filter(Boolean).join(' ') || code
    return { value: parts(value), name, text: one.id, node }
  })
}

const usbDevices = z.array(
  z.object({
    ...{ vendid: z.string(), prodid: z.string(), class: z.number(), busnum: z.number() },
    ...{ product: z.string().optional(), manufacturer: z.string().optional() },
    usbpath: z.string().optional(),
  }),
)
/** Nine is what others are plugged into. */
const hub = 9
async function usbOf(context: Context, node: string): Promise<HostChoice[]> {
  const all = await ask(context, { path: path`/nodes/${node}/hardware/usb` }, usbDevices)
  return all
    .filter((one) => one.class !== hub)
    .flatMap((one) => {
      const id = `${one.vendid}:${one.prodid}`
      const name = one.product ?? one.manufacturer ?? id
      const socket = one.usbpath && `${String(one.busnum)}-${one.usbpath}`
      return [
        { value: parts({ node, id }), name, text: '', node },
        // Of two that are alike, only the socket says which one.
        ...(socket ? [{ value: parts({ node, id, path: socket }), name, text: socket, node }] : []),
      ]
    })
}

async function onEveryHost(
  context: Context,
  of: (context: Context, node: string) => Promise<HostChoice[]>,
) {
  const { nodes } = await readHosts(context)
  const online = nodes.filter((one) => one.online)
  return (await Promise.all(online.map(({ name }) => of(context, name)))).flat()
}

const targets = z.array(z.object({ name: z.string(), comment: z.string().optional() }))
const macros = z.array(z.object({ macro: z.string(), descr: z.string() }))
/** The one role that has everything there is. */
const everything = z.record(z.string(), z.unknown())

export async function readChoices(context: Context, of: HostChoiceKind): Promise<HostChoice[]> {
  if (of === 'cards') return onEveryHost(context, pciOf)
  if (of === 'usb') return onEveryHost(context, usbOf)
  if (of === 'targets') {
    const all = await ask(context, { path: '/cluster/notifications/targets' }, targets)
    return all.map(({ name, comment = '' }) => ({ value: name, name, text: comment }))
  }
  if (of === 'macros') {
    const all = await ask(context, { path: '/cluster/firewall/macros' }, macros)
    return all
      .map(({ macro, descr }) => ({ value: macro, name: macro, text: descr }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  const all = await ask(context, { path: '/access/roles/Administrator' }, everything)
  return Object.keys(all)
    .sort()
    .map((name) => ({ value: name, name, text: '' }))
}

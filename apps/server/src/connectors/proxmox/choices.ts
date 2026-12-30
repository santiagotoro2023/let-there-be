import type { HostChoice, HostChoiceKind, HostFindKind } from '@let-there-be/shared'
import { z } from 'zod'
import { Problem } from '../../problem.ts'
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

const portal = z.string().transform((text) => text.replaceAll(',', ', '))
const shares = {
  nfs: z.array(z.object({ path: z.string(), options: z.string().default('') })),
  cifs: z.array(z.object({ share: z.string() })),
  iscsi: z.array(z.object({ target: z.string(), portal })),
  nvmeof: z.array(z.object({ subsysnqn: z.string(), portals: portal })),
  lvm: z.array(z.object({ vg: z.string(), free: z.number() })),
  lvmthin: z.array(z.object({ lv: z.string(), lv_size: z.number(), used: z.number() })),
  zfs: z.array(z.object({ pool: z.string(), free: z.number() })),
}

/** In what words the host says that nobody answered it, or that there is no such name. */
const quiet = /showmount|no portal of the target|no answer from portal|unable to resolve/

/**
 * Looks for what a storage can be made of. Never with a password: the host takes these questions only
 * in the address, and writes every address into its log.
 */
export async function findStorages(
  context: Context,
  { node, kind, at = '' }: { node: string; kind: HostFindKind; at?: string | undefined },
): Promise<HostChoice[]> {
  const look = async <Answer>(answer: z.ZodType<Answer>, values: Record<string, string> = {}) => {
    try {
      const where = `${path`/nodes/${node}/scan`}/${kind}`
      return await ask(context, { path: where, values }, answer)
    } catch (error) {
      if (error instanceof Problem && quiet.test(error.body.detail ?? '')) {
        throw new Problem('refused', { detail: 'nobody_there' })
      }
      throw error
    }
  }
  const plainly = (value: string, text = '', free?: number): HostChoice => ({
    ...{ value, name: value, text },
    ...(free !== undefined && { free }),
  })
  switch (kind) {
    case 'nfs': {
      const all = await look(shares.nfs, { server: at })
      return all.map((one) => plainly(one.path, one.options))
    }
    case 'cifs': {
      const all = await look(shares.cifs, { server: at })
      // Those with a dollar at the end are for Windows itself.
      return all.filter(({ share }) => !share.endsWith('$')).map(({ share }) => plainly(share))
    }
    case 'iscsi': {
      const all = await look(shares.iscsi, { portal: at })
      return all.map((one) => plainly(one.target, one.portal))
    }
    case 'nvmeof': {
      const all = await look(shares.nvmeof, { portal: at })
      return all.map((one) => plainly(one.subsysnqn, one.portals))
    }
    case 'lvm': {
      const all = await look(shares.lvm)
      return all.map((one) => plainly(one.vg, '', one.free))
    }
    case 'lvmthin': {
      const all = await look(shares.lvmthin, { vg: at })
      return all.map((one) => plainly(one.lv, '', one.lv_size - one.used))
    }
    case 'zfs': {
      const all = await look(shares.zfs)
      return all.map((one) => plainly(one.pool, '', one.free))
    }
  }
}

import { z } from 'zod'
import { Problem } from '../../problem.ts'
import type { Inside } from '../contract.ts'
import { ask, nothing, pause } from './api.ts'
import { config, find, ownPool, type Context } from './machines.ts'

/**
 * Work inside of a machine, through the guest agent of QEMU, which runs as root there. Only in
 * machines that we have made ourselves, also if the key may do everything on the host.
 */

/** Proxmox takes 60 KiB of text for one file. So many bytes are exactly that much in Base64. */
const partSize = 45 * 1024

const begun = z.object({ pid: z.int() })
const state = z.object({
  exited: z.union([z.boolean(), z.literal([0, 1])]).transform(Boolean),
  exitcode: z.int().optional(),
  'out-data': z.string().default(''),
  'err-data': z.string().default(''),
})

async function ourOwn(context: Context, id: string): Promise<string> {
  const { type, pool, base } = await find(context, id)
  if (type !== 'qemu' || pool !== ownPool) throw new Problem('forbidden', { detail: 'not_ours' })
  return base
}

export const inside: Inside<z.infer<typeof config>> = {
  run: async (context, machine, command) => {
    const base = await ourOwn(context, machine)
    const call = { method: 'POST', path: `${base}/agent/exec`, values: { command } } as const
    const { pid } = await ask(context, call, begun)
    for (;;) {
      const look = { path: `${base}/agent/exec-status`, values: { pid } }
      const now = await ask(context, look, state)
      if (now.exited) {
        if (now.exitcode === 0) return now['out-data']
        throw new Problem('refused', { detail: now['err-data'].trim().slice(0, 500) })
      }
      await pause(200, context.signal)
    }
  },
  write: async (context, machine, file, bytes) => {
    const base = await ourOwn(context, machine)
    const names: string[] = []
    for (let at = 0; at < bytes.length; at += partSize) {
      const name = `${file}.${String(names.length).padStart(4, '0')}`
      const values = {
        file: name,
        content: bytes.subarray(at, at + partSize).toString('base64'),
        // It is encoded already. Proxmox would do so with text only.
        encode: false,
      }
      await ask(context, { method: 'POST', path: `${base}/agent/file-write`, values }, nothing)
      names.push(name)
    }
    return names
  },
}

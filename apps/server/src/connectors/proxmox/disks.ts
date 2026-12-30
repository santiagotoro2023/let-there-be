import { hostDiskName, type HostDiskHealth } from '@let-there-be/shared'
import { z } from 'zod'
import { ask, begin, path } from './api.ts'
import type { Context } from './machines.ts'

const report = z.object({
  health: z.string().default('UNKNOWN'),
  wearout: z.coerce.string().optional(),
  text: z.string().optional(),
  attributes: z
    .array(
      z.object({
        name: z.string(),
        raw: z.coerce.string().default(''),
        value: z.coerce.string().default(''),
        worst: z.coerce.string().default(''),
        threshold: z.coerce.string().default(''),
        fail: z.coerce.string().default('-'),
      }),
    )
    .default([]),
})

/** What a disk says about itself. Old kinds have a table, new ones only text. */
export async function readDiskHealth(
  context: Context,
  { node, disk }: { node: string; disk: string },
): Promise<HostDiskHealth> {
  const values = { disk: hostDiskName.parse(disk) }
  const found = await ask(context, { path: path`/nodes/${node}/disks/smart`, values }, report)
  return {
    health: found.health,
    text: found.text?.trim() ?? '',
    values: found.attributes.map(({ fail, ...one }) => ({ ...one, failed: fail !== '-' })),
  }
}

/**
 * A fresh partition table, for a disk that nothing uses. Emptying one that has something on it is
 * for `root` alone: no key can do it.
 */
export const partitionDisk = (context: Context, { node, disk }: { node: string; disk: string }) =>
  begin(context, {
    path: path`/nodes/${node}/disks/initgpt`,
    values: { disk },
  })

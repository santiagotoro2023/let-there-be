import { z } from 'zod'

/** `restore`, `update`: made by the app itself right before, as the way back. */
export const backupReasons = ['daily', 'manual', 'restore', 'update'] as const
export type BackupReason = (typeof backupReasons)[number]

/** A backup of Let There Be itself. */
export const backup = z.strictObject({
  id: z.string(),
  /** Date and time where the server is. Has to be typed to restore or delete it. */
  name: z.string(),
  createdAt: z.string(),
  reason: z.enum(backupReasons),
  /** Of Let There Be, on that day. */
  version: z.string(),
  size: z.number(),
})
export type Backup = z.infer<typeof backup>

export const backupsView = z.strictObject({
  backups: z.array(backup),
  folder: z.string(),
  /** Bytes that are left where they are. */
  free: z.number(),
  /** Whoever loses that disk loses both. */
  sameDisk: z.boolean(),
  /** The task that is making one right now. */
  running: z.string().nullable(),
})
export type BackupsView = z.infer<typeof backupsView>

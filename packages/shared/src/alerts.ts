import { z } from 'zod'

/** What Let There Be says about itself. Apps bring their own kinds. */
export const ownAlerts = [
  'task_failed',
  'job_failed',
  'certificate_ends',
  'certificate_failed',
  'agent_old',
  'silent',
  'certificate',
  'backup_old',
  'update_new',
] as const

export const alert = z.strictObject({
  id: z.string(),
  kind: z.string(),
  /** Empty for Let There Be itself. */
  app: z.string().nullable(),
  /** The name of what it is about, or nothing. */
  thing: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  /** Until when this person does not want to hear about it. */
  mutedUntil: z.string().nullable(),
})
export type Alert = z.infer<typeof alert>

export const alertsView = z.strictObject({ open: z.array(alert), resolved: z.array(alert) })
export type AlertsView = z.infer<typeof alertsView>

/** An hour, a day, a week. */
export const muteHours = [1, 24, 24 * 7] as const
export const mute = z.strictObject({ hours: z.literal(muteHours) })

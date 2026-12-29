import { z } from 'zod'

/** Why `deploy/update.sh` has changed nothing, or has gone back. */
export const updateProblems = [
  'version',
  'download',
  'signature',
  'backup',
  'start',
  'stuck',
] as const
export type UpdateProblem = (typeof updateProblems)[number]

export const release = z.strictObject({
  version: z.string(),
  /** What has changed, at the project's page. */
  url: z.string(),
  publishedAt: z.string(),
})
export type Release = z.infer<typeof release>

/** The update of Let There Be itself. */
export const updateView = z.strictObject({
  current: z.string(),
  /** The newest one, if it is newer than this one. */
  next: release.nullable(),
  /** Whether it looks once a day. */
  watch: z.boolean(),
  /** When it last got an answer. */
  lookedAt: z.string().nullable(),
  /** The last look got no answer. */
  failed: z.boolean(),
  /** Whether the machine takes requests from here (`deploy/let-there-be-update.path`). */
  canInstall: z.boolean(),
  progress: z
    .strictObject({
      /** `waiting`: the machine has not picked it up yet. */
      state: z.enum(['waiting', 'running', 'failed']),
      version: z.string(),
      problem: z.enum(updateProblems).nullable(),
      since: z.string(),
    })
    .nullable(),
})
export type UpdateView = z.infer<typeof updateView>

export const updateWatch = z.strictObject({ watch: z.boolean() })

import { z } from 'zod'
import { errorCodes } from './errors.ts'

/** `waiting`: another task holds what this one needs. `undone`: everything is as it was before. */
export const taskStates = ['waiting', 'running', 'undoing', 'done', 'failed', 'undone'] as const
export type TaskState = (typeof taskStates)[number]
export const stepStates = ['waiting', 'running', 'done', 'failed', 'undone'] as const

/** Something that takes longer than a request, and goes on without a browser. */
export const task = z.strictObject({
  id: z.string(),
  kind: z.string(),
  /** The app it belongs to. Empty for Let There Be itself. */
  app: z.string().nullable(),
  /** The name of what it is about, or nothing. */
  thing: z.string(),
  state: z.enum(taskStates),
  createdAt: z.string(),
  endedAt: z.string().nullable(),
  /** Why it failed, and whether that was while undoing. */
  problem: z
    .strictObject({ code: z.enum(errorCodes), detail: z.string(), undoing: z.boolean() })
    .nullable(),
  /** How far it is, in bytes. Empty if it does not know. */
  progress: z.strictObject({ done: z.number(), total: z.number() }).nullable(),
})
export type Task = z.infer<typeof task>

export const taskDetails = z.strictObject({
  ...task.shape,
  steps: z.array(
    z.strictObject({
      id: z.string(),
      state: z.enum(stepStates),
      startedAt: z.string().nullable(),
      endedAt: z.string().nullable(),
    }),
  ),
  /** The last lines, as the programs behind it said them. */
  log: z.array(z.strictObject({ at: z.string(), step: z.string(), text: z.string() })),
  /** Whether this person can take it back. */
  canUndo: z.boolean(),
  /** Whether this person can let it go on after a failure. */
  canRepeat: z.boolean(),
})
export type TaskDetails = z.infer<typeof taskDetails>

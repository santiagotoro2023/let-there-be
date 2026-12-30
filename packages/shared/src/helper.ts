import { z } from 'zod'
import { modelName } from './models.ts'

/** The helper beside every page: which model it is, and for whom (docs/HELPER.md). */

export const helperSettings = z.strictObject({
  /** The connected app that the model runs in. Without it, or without a model, there is no helper. */
  app: z.string().max(64).nullable(),
  model: modelName.nullable(),
  /**
   * How many tokens it keeps in mind. Its tools and what they find need room, more than most
   * services give a model by themselves.
   */
  context: z.int().min(4096).max(1_048_576),
  /** Whether it thinks first, or how much, in the words of the model. Nothing: as the model does. */
  think: z.union([z.boolean(), z.string().min(1).max(20)]).nullable(),
  /** What it should always know, in the words of an admin. */
  instructions: z.string().max(20_000),
  /** Otherwise only those below, and owners. */
  everyone: z.boolean(),
  roleIds: z.array(z.string().max(64)).max(200),
  groupIds: z.array(z.string().max(64)).max(200),
})
export type HelperSettings = z.infer<typeof helperSettings>

export const defaultHelper: HelperSettings = {
  ...{ app: null, model: null, context: 16_384, think: null, instructions: '' },
  ...{ everyone: true, roleIds: [], groupIds: [] },
}

/** How the last "Try it" went. */
export const helperTrial = z.strictObject({
  ...{ app: z.string(), model: z.string(), at: z.string() },
  /** It has used a tool and then answered. */
  worked: z.boolean(),
  ms: z.number(),
})
export type HelperTrial = z.infer<typeof helperTrial>

export const helperView = z.strictObject({
  settings: helperSettings,
  tried: helperTrial.nullable(),
})
export type HelperView = z.infer<typeof helperView>

/** What everybody who may use it knows about it. Comes with the session. */
export const helperState = z.strictObject({
  /** Where it runs: ID and name of the app. */
  app: z.string(),
  name: z.string(),
  model: z.string(),
  /** The host that everything is sent to, if the model does not run in the house. */
  away: z.string().nullable(),
})
export type HelperState = z.infer<typeof helperState>

/** The page somebody asks from. Its facts are what they see there anyway. */
export const helperPage = z.strictObject({
  name: z.string().min(1).max(200),
  path: z.string().startsWith('/').max(500),
  facts: z.string().max(20_000),
})
export type HelperPage = z.infer<typeof helperPage>

/** Where the pages of this app are, in the words of the person, so that it can lead there. */
export const helperPlaces = z
  .array(z.strictObject({ title: z.string().max(200), path: z.string().startsWith('/').max(500) }))
  .max(200)

export const helperQuestion = z.strictObject({
  page: helperPage.optional(),
  places: helperPlaces.optional(),
})
export type HelperQuestion = z.infer<typeof helperQuestion>

export const helperTry = z.strictObject({
  app: z.string().max(64),
  model: modelName,
  context: helperSettings.shape.context,
  think: helperSettings.shape.think,
  text: z.string().trim().min(1).max(500),
})
export type HelperTry = z.infer<typeof helperTry>

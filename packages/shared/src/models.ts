import { z } from 'zod'

/** Language models, whichever program runs them (docs/services/ollama.md). */

/** What a model can do besides writing. */
export const modelAbilities = [
  'completion',
  'tools',
  'insert',
  'vision',
  'embedding',
  'thinking',
  'image',
  'audio',
  'decision',
  'speech',
] as const
export type ModelAbility = (typeof modelAbilities)[number]

const whole = (min: number, max: number) => z.int().min(min).max(max)
const share = z.number().min(0).max(1)

/**
 * Every parameter a model of Ollama takes. Checked here, because Ollama takes any value for a model
 * that is saved and only says no when somebody asks it something. `docs/coverage/ollama.md` lists
 * them, and a test compares.
 */
export const modelParameters = z.strictObject({
  temperature: z.number().min(0).max(5),
  num_ctx: whole(1, 10_000_000),
  num_predict: whole(-2, 10_000_000),
  stop: z.array(z.string().min(1).max(200)).max(50),
  seed: whole(-1, 2_147_483_647),
  top_k: whole(0, 100_000),
  top_p: share,
  min_p: share,
  repeat_penalty: z.number().min(0).max(10),
  repeat_last_n: whole(-1, 10_000_000),
  presence_penalty: z.number().min(-2).max(2),
  frequency_penalty: z.number().min(-2).max(2),
  num_keep: whole(-1, 10_000_000),
  num_gpu: whole(-1, 10_000),
  main_gpu: whole(0, 1000),
  num_thread: whole(0, 10_000),
  num_batch: whole(1, 1_000_000),
  use_mmap: z.boolean(),
  draft_num_predict: whole(0, 10_000),
})
export type ModelParameters = z.infer<typeof modelParameters>
export type ModelParameter = keyof ModelParameters

/** What counts if nobody says anything, from its source. Without a value it decides by itself. */
export const modelDefaults: Partial<ModelParameters> = {
  temperature: 0.8,
  num_predict: -1,
  stop: [],
  seed: -1,
  top_k: 40,
  top_p: 0.9,
  min_p: 0,
  repeat_penalty: 1,
  repeat_last_n: 64,
  presence_penalty: 0,
  frequency_penalty: 0,
  num_keep: 4,
  num_batch: 512,
}

/** As its project allows it. A name with a space or a slash too many is refused before it is sent. */
export const modelName = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .regex(/^[\w.-]+(?::\d+)?(?:\/[\w.-]+){0,3}(?::[\w.-]+)?$/)

export const languageModel = z.strictObject({
  name: z.string(),
  /** In bytes, on the disk. Zero if it runs somewhere else. */
  size: z.number(),
  changedAt: z.string(),
  /** As its maker writes it, for example "8.0B". */
  parameters: z.string(),
  /** How strongly it was made smaller, for example "Q4_K_M". */
  quantization: z.string(),
  family: z.string(),
  /** The most it can keep in mind, in tokens. */
  longestContext: z.number().nullable(),
  abilities: z.array(z.enum(modelAbilities)),
  /** Where it runs, if not here. */
  remote: z.string().nullable(),
  /** Ready to answer at once. */
  loaded: z
    .strictObject({
      /** When it leaves the memory if nobody asks. Empty: it stays. */
      until: z.string().nullable(),
      /** In bytes. */
      memory: z.number(),
      /** Of that on the graphics card. */
      graphics: z.number(),
      context: z.number(),
    })
    .nullable(),
})
export type LanguageModel = z.infer<typeof languageModel>

const exampleMessage = z.strictObject({
  role: z.enum(['system', 'user', 'assistant']),
  content: z.string().max(100_000),
})

export const languageModelDetails = z.strictObject({
  name: z.string(),
  /** On which one it is based. */
  base: z.string(),
  system: z.string(),
  template: z.string(),
  licences: z.array(z.string()),
  parameters: modelParameters.partial(),
  messages: z.array(exampleMessage),
  abilities: z.array(z.enum(modelAbilities)),
  /** How much it can think first: not, by itself, or in steps with names. */
  thinking: z
    .strictObject({
      values: z.array(z.union([z.boolean(), z.string()])),
      default: z.union([z.boolean(), z.string()]).nullable(),
    })
    .nullable(),
  requires: z.string(),
  renderer: z.string(),
  parser: z.string(),
  /** How it was built, as its file says it. */
  build: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
})
export type LanguageModelDetails = z.infer<typeof languageModelDetails>

/** What a model of one's own is made of. */
export const newLanguageModel = z.strictObject({
  name: modelName,
  from: modelName,
  system: z.string().max(100_000).optional(),
  template: z.string().max(200_000).optional(),
  licence: z.string().max(500_000).optional(),
  parameters: modelParameters.partial().optional(),
  messages: z.array(exampleMessage).max(200).optional(),
  renderer: z.string().max(100).optional(),
  parser: z.string().max(100).optional(),
  requires: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional(),
})
export type NewLanguageModel = z.infer<typeof newLanguageModel>

export const suggestedModel = z.strictObject({
  name: z.string(),
  description: z.string(),
  /** In bytes, so that somebody can see whether it fits. */
  memory: z.number().nullable(),
})
export type SuggestedModel = z.infer<typeof suggestedModel>

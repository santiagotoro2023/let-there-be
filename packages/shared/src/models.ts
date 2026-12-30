import { z } from 'zod'
import { tuning, type Tuning } from './tuning.ts'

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

const number = (of: Tuning) => z.number().min(tuning[of].min).max(tuning[of].max)
const whole = (of: Tuning) => z.int().min(tuning[of].min).max(tuning[of].max)

/**
 * Every parameter a model of Ollama takes. Checked here, because Ollama takes any value for a model
 * that is saved and only says no when somebody asks it something. `docs/coverage/ollama.md` lists
 * them.
 */
export const modelParameters = z.strictObject({
  temperature: number('temperature'),
  num_ctx: whole('num_ctx'),
  num_predict: whole('num_predict'),
  stop: z.array(z.string().min(1).max(200)).max(50),
  seed: whole('seed'),
  top_k: whole('top_k'),
  top_p: number('top_p'),
  min_p: number('min_p'),
  repeat_penalty: number('repeat_penalty'),
  repeat_last_n: whole('repeat_last_n'),
  presence_penalty: number('presence_penalty'),
  frequency_penalty: number('frequency_penalty'),
  num_keep: whole('num_keep'),
  num_gpu: whole('num_gpu'),
  main_gpu: whole('main_gpu'),
  num_thread: whole('num_thread'),
  num_batch: whole('num_batch'),
  use_mmap: z.boolean(),
  draft_num_predict: whole('draft_num_predict'),
})
export type ModelParameters = z.infer<typeof modelParameters>

/** As its project allows it. A name with a space or a slash too many is refused before it is sent. */
export const modelName = z
  .string()
  .trim()
  .min(1)
  .max(200)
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

/** Asks a model once, to see what it is like. Nothing of it is kept. */
export const modelTry = z.strictObject({
  name: modelName,
  text: z.string().min(1).max(20_000),
  /** What comes after the gap, for models that can fill one. */
  after: z.string().max(20_000).optional(),
  /** It gets exactly this text and goes on writing, instead of being asked. */
  raw: z.boolean(),
  /** The most words, or parts of words, that it writes. */
  length: z.int().min(1).max(512),
})
export type ModelTry = z.infer<typeof modelTry>

const triedWord = z.strictObject({
  text: z.string(),
  /** How likely it found this one, from 0 to 1. */
  sure: z.number(),
})
export const modelTried = z.strictObject({
  /** The text as the model really gets it, with everything around it. */
  prompt: z.string(),
  /** What it thought first, if it does that. */
  thinking: z.string(),
  text: z.string(),
  /** One after the other, with what it nearly said instead. Also those it only thought. */
  words: z.array(z.strictObject({ ...triedWord.shape, others: z.array(triedWord) })),
})
export type ModelTried = z.infer<typeof modelTried>

/** How alike two texts are to a model that turns text into numbers. */
export const modelCompare = z.strictObject({
  name: modelName,
  texts: z.tuple([z.string().min(1).max(20_000), z.string().min(1).max(20_000)]),
})
export const modelCompared = z.strictObject({
  /** 1 is the same meaning, 0 nothing in common. */
  alike: z.number(),
  numbers: z.int(),
})
export type ModelCompared = z.infer<typeof modelCompared>

/** The machine that Ollama runs on, as our agent sees it there. */
export const ollamaMachine = z.strictObject({
  machine: z.string(),
  running: z.boolean(),
  /** Of the settings that these are, so that nobody overwrites what they have not seen. */
  digest: z.string(),
  /** The environment it is started with, as far as it has to do with it. */
  settings: z.record(z.string(), z.string()),
  /** Without a driver nothing can use a card. */
  cards: z.array(z.strictObject({ code: z.string(), driver: z.string() })),
  /** In bytes. The disk is the one that the models lie on. */
  memory: z.number(),
  diskFree: z.number(),
  diskSize: z.number(),
})
export type OllamaMachine = z.infer<typeof ollamaMachine>
/** Nobody can tell without our agent. */
export const ollamaServer = z.strictObject({ ours: ollamaMachine.nullable() })
export type OllamaServer = z.infer<typeof ollamaServer>
export const ollamaServerChange = z.strictObject({
  digest: z.string().max(64),
  /** All that are to be set. The others are as Ollama has them. */
  settings: z.record(z.string().regex(/^[A-Z][A-Z\d_]{1,60}$/), z.string().max(2000)),
})

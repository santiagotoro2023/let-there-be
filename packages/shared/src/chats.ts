import { z } from 'zod'
import { errorCodes } from './errors.ts'
import { modelName, modelParameters } from './models.ts'

/** Conversations with a model. They are kept here, not where the model runs. */

export const mostChatText = 200_000

/** What somebody can set for one chat. What is missing is as the model has it. */
export const chatSettings = z.strictObject({
  /** Read before everything else. */
  system: z.string().max(100_000).optional(),
  parameters: modelParameters.partial().optional(),
  /** Whether it thinks first, or how much, in the words of the model. */
  think: z.union([z.boolean(), z.string().min(1).max(20)]).optional(),
  /** How long the model stays in memory afterwards. Minus one: until somebody takes it out. */
  minutes: z.int().min(-1).max(100_000).optional(),
  /** Answers as JSON, any or after a JSON schema. */
  format: z.union([z.literal('json'), z.record(z.string(), z.unknown())]).optional(),
  /** Leaves out the oldest messages if it gets too long. Otherwise it refuses. */
  truncate: z.boolean().optional(),
  /** Goes on writing when its memory is full, and forgets the beginning. */
  shift: z.boolean().optional(),
})
export type ChatSettings = z.infer<typeof chatSettings>

/** How an answer came about. Times in milliseconds. */
export const answerFacts = z.strictObject({
  /** How much it wrote, and how long that took. */
  tokens: z.number(),
  writingMs: z.number(),
  /** How much it had to read first. */
  read: z.number(),
  readingMs: z.number(),
  loadingMs: z.number(),
  /** It had to end before it was done. */
  isCut: z.boolean(),
})
export type AnswerFacts = z.infer<typeof answerFacts>

export const chatMessage = z.strictObject({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  /** What it thought before it answered. */
  thinking: z.string(),
  /** Who answered. */
  model: z.string().nullable(),
  at: z.string(),
  state: z.enum(['writing', 'done', 'stopped', 'failed']),
  problem: z.strictObject({ code: z.enum(errorCodes), detail: z.string().optional() }).nullable(),
  facts: answerFacts.nullable(),
})
export type ChatMessage = z.infer<typeof chatMessage>

export const chatSummary = z.strictObject({
  id: z.string(),
  title: z.string(),
  model: z.string(),
  changedAt: z.string(),
  isWriting: z.boolean(),
  /** Where the words that somebody looks for stand, with a little around them. */
  found: z.string().nullable(),
})
export type ChatSummary = z.infer<typeof chatSummary>

export const chat = chatSummary.omit({ found: true }).extend({
  app: z.string(),
  settings: chatSettings,
  messages: z.array(chatMessage),
})
export type Chat = z.infer<typeof chat>

const text = z.string().trim().min(1).max(mostChatText)

export const newChat = z.strictObject({
  model: modelName,
  text,
  settings: chatSettings.optional(),
})
export type NewChat = z.infer<typeof newChat>

/** Another message, or an earlier one once more. */
export const newMessage = z
  .strictObject({
    text: text.optional(),
    /** One of their own messages. It and everything after it is replaced. */
    instead: z.uuid().optional(),
    model: modelName.optional(),
  })
  .refine(({ text: said, instead }) => said !== undefined || instead !== undefined)
export type NewMessage = z.infer<typeof newMessage>

export const chatChange = z.strictObject({
  title: z.string().trim().min(1).max(200).optional(),
  model: modelName.optional(),
  settings: chatSettings.optional(),
})
export type ChatChange = z.infer<typeof chatChange>

/** What `GET /api/chats/<id>/live` says while an answer is being written. */
export type AnswerNews =
  /** Everything so far. Always the first one. */
  | { type: 'now'; message: string; isLoading: boolean; thinking: string; text: string }
  | { type: 'more'; thinking: string; text: string }
  /** It is over. The chat itself says how. */
  | { type: 'end' }

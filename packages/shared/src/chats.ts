import { z } from 'zod'
import { errorCodes } from './errors.ts'
import { helperQuestion } from './helper.ts'
import { modelName, modelParameters } from './models.ts'
import { uploadId } from './uploads.ts'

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
  /** May look things up on the web. What it searches for leaves the house. */
  web: z.boolean().optional(),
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

const stepProblem = z
  .strictObject({ code: z.enum(errorCodes), detail: z.string().optional() })
  .nullable()

/** What the helper did before it answered, or would do if somebody lets it. */
export const chatStep = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('read'),
    id: z.string(),
    /** `alerts`, `web_search`, or for something of an app its connector and what was read: `ollama.models`. */
    tool: z.string(),
    app: z.string().nullable(),
    /** The one thing it is about, or nothing. */
    about: z.string(),
    state: z.enum(['running', 'done', 'failed']),
  }),
  z.strictObject({
    type: z.literal('proposal'),
    id: z.string(),
    app: z.string(),
    /** `ollama.model.delete`. */
    kind: z.string(),
    /** `model.delete`. */
    action: z.string(),
    level: z.union([z.literal(1), z.literal(2)]),
    /** What it is done to. From the action itself, not from the words of the model. */
    object: z.string(),
    input: z.record(z.string(), z.unknown()),
    state: z.enum(['open', 'running', 'done', 'failed', 'cancelled']),
    problem: stepProblem,
    /** If it goes on for longer. */
    task: z.string().nullable(),
  }),
])
export type ChatStep = z.infer<typeof chatStep>
export type Proposal = Extract<ChatStep, { type: 'proposal' }>

export const chatMessage = z.strictObject({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  /** What somebody has shown it. */
  pictures: z.array(uploadId),
  /** What it thought before it answered. */
  thinking: z.string(),
  /** Only the helper has some. */
  steps: z.array(chatStep),
  /** Who answered. */
  model: z.string().nullable(),
  at: z.string(),
  state: z.enum(['writing', 'done', 'stopped', 'failed']),
  problem: stepProblem,
  facts: answerFacts.nullable(),
})
export type ChatMessage = z.infer<typeof chatMessage>

/** `trial`: an admin tries whether a model is good enough. It stands in no list. */
export const chatKinds = ['chat', 'helper', 'trial'] as const

export const chatSummary = z.strictObject({
  id: z.string(),
  app: z.string(),
  kind: z.enum(chatKinds),
  title: z.string(),
  model: z.string(),
  changedAt: z.string(),
  isWriting: z.boolean(),
  /** Where the words that somebody looks for stand, with a little around them. */
  found: z.string().nullable(),
})
export type ChatSummary = z.infer<typeof chatSummary>

export const chat = chatSummary.omit({ found: true }).extend({
  settings: chatSettings,
  messages: z.array(chatMessage),
})
export type Chat = z.infer<typeof chat>

const text = z.string().trim().min(1).max(mostChatText)
/** Pictures that were uploaded before, by the same person. */
const pictures = z.array(uploadId).max(8).optional()

export const newChat = z.strictObject({
  model: modelName,
  text,
  pictures,
  settings: chatSettings.optional(),
})
export type NewChat = z.infer<typeof newChat>

export const newHelperChat = helperQuestion.extend({ text })
export type NewHelperChat = z.infer<typeof newHelperChat>

/** Another message, or an earlier one once more. */
export const newMessage = z
  .strictObject({
    text: text.optional(),
    /** Not for the helper. Asked again, a question keeps the ones it had. */
    pictures,
    /** One of their own messages. It and everything after it is replaced. */
    instead: z.uuid().optional(),
    model: modelName.optional(),
    /** Only the helper wants to know them. */
    ...helperQuestion.shape,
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
  /** Everything so far. Always the first one, and again when there is more than words. */
  | {
      type: 'now'
      message: string
      isLoading: boolean
      thinking: string
      text: string
      steps: ChatStep[]
    }
  | { type: 'more'; thinking: string; text: string }
  /** It is over. The chat itself says how. */
  | { type: 'end' }

import type { ChatSettings, LanguageModelDetails } from '@let-there-be/shared'

type Parameters = LanguageModelDetails['parameters']

const same = (one: unknown, two: unknown) => JSON.stringify(one) === JSON.stringify(two)

/** The parameters that count in a chat: its own, and for the rest those of the model. */
export const inChat = (own: Parameters | undefined, model: Parameters): Parameters => ({
  ...model,
  ...own,
})

/** Only what differs is kept. Another model then still brings its own along. */
export const ownOnes = (all: Parameters, model: Parameters): Parameters =>
  Object.fromEntries(
    Object.entries(all).filter(
      ([name, value]) => value !== undefined && !same(value, model[name as 'seed']),
    ),
  )

/** What is as usual is left out, so that nothing counts that nobody has set. */
export function tidy({ system, parameters, ...rest }: ChatSettings): ChatSettings {
  return {
    ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)),
    ...(system?.trim() && { system }),
    ...(parameters && Object.keys(parameters).length > 0 && { parameters }),
  }
}

/** A JSON schema that somebody has written. Undefined if it is none. */
export function schemaFrom(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text)
    const isObject = typeof value === 'object' && value !== null && !Array.isArray(value)
    return isObject ? (value as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

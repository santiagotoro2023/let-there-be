import type { LanguageModelDetails, NewLanguageModel } from '@let-there-be/shared'

/** What somebody can change about a model. The same as in the original, until they do. */
export type Draft = Pick<
  LanguageModelDetails,
  'system' | 'template' | 'messages' | 'renderer' | 'parser' | 'requires'
> & { parameters: LanguageModelDetails['parameters']; licence: string }

export const draftOf = (model: LanguageModelDetails): Draft => ({
  ...{ system: model.system, template: model.template, messages: model.messages },
  ...{ renderer: model.renderer, parser: model.parser, requires: model.requires },
  parameters: model.parameters,
  // Its own stays. This is for one more.
  licence: '',
})

const same = (one: unknown, two: unknown) => JSON.stringify(one) === JSON.stringify(two)

export const isChanged = (draft: Draft, model: LanguageModelDetails): boolean => {
  const { parameters, ...rest } = draftOf(model)
  const { parameters: mine, ...others } = draft
  const names = new Set([...Object.keys(parameters), ...Object.keys(mine)])
  return (
    !same(rest, others) ||
    [...names].some((name) => !same(parameters[name as 'seed'], mine[name as 'seed']))
  )
}

/**
 * What Ollama has to be told to make this from `origin`: only what is different, because
 * everything else comes along by itself.
 */
export function wishFor(
  draft: Draft,
  origin: LanguageModelDetails,
): Omit<NewLanguageModel, 'name'> {
  const before = draftOf(origin)
  const parameters = Object.fromEntries(
    Object.entries(draft.parameters).filter(
      ([name, value]) => !same(value, before.parameters[name as 'seed']),
    ),
  )
  const texts = (
    ['system', 'template', 'renderer', 'parser', 'requires', 'licence'] as const
  ).filter((field) => draft[field] !== before[field] && draft[field] !== '')
  return {
    from: origin.name,
    ...Object.fromEntries(texts.map((field) => [field, draft[field]])),
    ...(Object.keys(parameters).length > 0 && { parameters }),
    ...(!same(draft.messages, before.messages) && { messages: draft.messages }),
  }
}

/** Ollama has no word for "none of it": what the origin says cannot be emptied, only replaced. */
export const cannotEmpty = (
  field: 'system' | 'template',
  draft: Draft,
  origin: LanguageModelDetails,
): boolean => draft[field] === '' && origin[field] !== ''

/** One per line. A line break inside one is written as `\n`, as programmers do. */
export const stopsAsText = (stops: readonly string[]): string =>
  stops.map((stop) => stop.replaceAll('\\', '\\\\').replaceAll('\n', '\\n')).join('\n')
export const stopsFromText = (text: string): string[] =>
  text
    .split('\n')
    .filter(Boolean)
    .map((line) => line.replace(/\\(\\|n)/g, (_, sign) => (sign === 'n' ? '\n' : '\\')))

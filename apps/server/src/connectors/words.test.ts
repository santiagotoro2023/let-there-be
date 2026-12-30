import { describe, expect, it } from 'vitest'
import { enLater } from '../../../web/src/i18n/enLater.ts'
import { connectors } from './index.ts'

/** Finds `ollama.model.load` in the texts. */
const at = (texts: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (inside, part) =>
        typeof inside === 'object' ? (inside as Record<string, unknown> | null)?.[part] : undefined,
      texts,
    )

describe('what the helper may use', () => {
  it('has words for the person who sees it, not only for the model', () => {
    const { did, deeds } = enLater.helper
    const missing = connectors.flatMap(({ id, reads = [], actions = [] }) => [
      ...reads
        .filter(
          ({ forModel, id: read }) => forModel && typeof at(did, `${id}.${read}`) !== 'string',
        )
        .map((read) => `did.${id}.${read.id}`),
      ...actions
        .filter(({ forModel }) => forModel)
        .flatMap((action) => ['title', 'text', 'do'].map((part) => `${id}.${action.id}.${part}`))
        .filter((path) => typeof at(deeds, path) !== 'string'),
    ])
    expect(missing).toEqual([])
  })
})

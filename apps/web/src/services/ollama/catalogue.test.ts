import { expect, it } from 'vitest'
import { firstModels, knownModels } from './catalogue'

const names = (version: string | null) =>
  knownModels({ version }).flatMap(({ models }) => models.map(({ name }) => name))

it('proposes only what this Ollama can run', () => {
  expect(names('0.40.26')).toContain('bonsai-2:4b')
  // 0.40.5 is older than 0.40.6, but newer than 0.9.0.
  expect(names('0.40.5')).not.toContain('bonsai-2:4b')
  expect(names('0.40.5')).toContain('qwen3.5:4b')
  expect(names('0.9.0')).toEqual(['granite4.1:3b'])
})

it('names each model once, and the smallest first', () => {
  const all = names(null)
  expect(new Set(all).size).toBe(all.length)
  const sizes = knownModels({ version: null }).flatMap(({ models }) =>
    models.map(({ size }) => size),
  )
  expect(sizes).toEqual(sizes.toSorted((one, two) => one - two))
})

it('begins with a few that suit the machine', () => {
  const some = (hasCard: boolean) => firstModels({ version: null }, hasCard)
  const best = (hasCard: boolean) => some(hasCard).find(({ isBest }) => isBest)?.name
  expect([best(true), best(false)]).toEqual(['qwen3.5:9b', 'bonsai-2:4b'])
  expect(some(false).every(({ size }) => size < 4e9)).toBe(true)
})

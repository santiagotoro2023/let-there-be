import type { LanguageModelDetails } from '@let-there-be/shared'
import { describe, expect, it } from 'vitest'
import { cannotEmpty, draftOf, isChanged, stopsAsText, stopsFromText, wishFor } from './draft'

const origin: LanguageModelDetails = {
  ...{ name: 'qwen3:0.6b', base: '', system: '', template: '{{ .Prompt }}', licences: ['Apache'] },
  parameters: { top_k: 20, stop: ['<|im_end|>'] },
  ...{ messages: [], abilities: ['completion'], thinking: null },
  ...{ requires: '', renderer: '', parser: '', build: {} },
}

describe('the draft of a model', () => {
  it('is nothing new until somebody changes something', () => {
    const draft = draftOf(origin)
    expect(isChanged(draft, origin)).toBe(false)
    expect(wishFor(draft, origin)).toEqual({ from: 'qwen3:0.6b' })
    // The order in which something was typed does not count.
    const { top_k, stop } = origin.parameters
    expect(isChanged({ ...draft, parameters: { stop, top_k } }, origin)).toBe(false)
  })

  it('tells Ollama only what is different', () => {
    const draft = { ...draftOf(origin), system: 'Be brief.' }
    draft.parameters = { ...draft.parameters, temperature: 0, stop: ['END'] }
    expect(isChanged(draft, origin)).toBe(true)
    expect(wishFor(draft, origin)).toEqual({
      ...{ from: 'qwen3:0.6b', system: 'Be brief.' },
      parameters: { temperature: 0, stop: ['END'] },
    })
  })

  it('back to the default of the origin says nothing about it', () => {
    const own = { ...origin, name: 'mine:latest', parameters: { top_k: 5 } }
    const draft = draftOf(own)
    draft.parameters = origin.parameters
    expect(isChanged(draft, own)).toBe(true)
    expect(wishFor(draft, origin)).toEqual({ from: 'qwen3:0.6b' })
  })

  it('knows what cannot be emptied', () => {
    const draft = { ...draftOf(origin), template: '' }
    expect(cannotEmpty('template', draft, origin)).toBe(true)
    expect(cannotEmpty('system', draft, origin)).toBe(false)
  })
})

describe('stop words', () => {
  it.each([[[]], [['END']], [['a b', '\n\nUser:', '\\n', 'C:\\new']]])('%j', (stops) => {
    expect(stopsFromText(stopsAsText(stops))).toEqual(stops)
  })
})

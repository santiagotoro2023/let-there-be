import { describe, expect, it } from 'vitest'
import { inChat, ownOnes, schemaFrom, tidy } from './chatSettings'

describe('the settings of a chat', () => {
  const model = { temperature: 0.6, stop: ['END'], top_k: 20 }

  it('keeps only what differs from the model', () => {
    const all = inChat({ temperature: 0.1 }, model)
    expect(all).toEqual({ ...model, temperature: 0.1 })
    expect(ownOnes(all, model)).toEqual({ temperature: 0.1 })
    expect(ownOnes({ ...model, stop: ['END'] }, model)).toEqual({})
    expect(ownOnes({ ...model, temperature: undefined }, model)).toEqual({})
  })

  it('leaves out what is as usual', () => {
    expect(tidy({ system: '  ', parameters: {}, minutes: undefined, think: false })).toEqual({
      think: false,
    })
  })

  it('takes only an object for a schema', () => {
    expect(schemaFrom('{"type":"object"}')).toEqual({ type: 'object' })
    for (const wrong of ['', '[]', '"json"', 'null', '{']) expect(schemaFrom(wrong)).toBeUndefined()
  })
})

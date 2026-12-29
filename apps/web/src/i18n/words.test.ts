import { describe, expect, it } from 'vitest'
import { flatTexts, withWords } from '.'

const texts = { home: { title: 'Home', empty: 'Nothing' }, ui: { close: 'Close' } }

describe("somebody's own words", () => {
  it('take the place of ours, and the rest stays', () => {
    expect(withWords(texts, { 'home.title': 'Start' })).toEqual({
      home: { title: 'Start', empty: 'Nothing' },
      ui: { close: 'Close' },
    })
    expect(texts.home.title).toBe('Home')
  })

  it('do nothing for a text that does not exist', () => {
    const words = { 'home.gone': 'x', home: 'x', 'constructor.name': 'x', toString: 'x' }
    expect(withWords(texts, words)).toEqual(texts)
  })

  it('are left out if they lost a field, or would fetch another text', () => {
    const ours = { a: 'Open {{name}}', b: 'Close' }
    expect(withWords(ours, { a: 'Open it', b: '$t(b)' })).toEqual(ours)
    expect(withWords(ours, { a: '{{name}}: go' })).toEqual({ a: '{{name}}: go', b: 'Close' })
  })

  it('are found by the same names that the list uses', () => {
    expect(flatTexts(texts)).toEqual([
      ['home.title', 'Home'],
      ['home.empty', 'Nothing'],
      ['ui.close', 'Close'],
    ])
  })
})

import { describe, expect, it } from 'vitest'
import { layouts, pressesFor } from './typing'

const typed = (text: string, layout: (typeof layouts)[number]) =>
  pressesFor(text, layout).presses.map(({ code, shift, altGraph, dead }) =>
    [shift && 'Shift', altGraph && 'AltGr', code, dead && 'dead'].filter(Boolean).join(' '),
  )

describe('typing a text into a machine', () => {
  it('presses the keys of the keyboard that is set there', () => {
    expect(typed('Zy@/', 'us')).toEqual(['Shift KeyZ', 'KeyY', 'Shift Digit2', 'Slash'])
    expect(typed('Zy@/', 'ch')).toEqual(['Shift KeyY', 'KeyZ', 'AltGr Digit2', 'Shift Digit7'])
    expect(typed('Zy@/', 'de')).toEqual(['Shift KeyY', 'KeyZ', 'AltGr KeyQ', 'Shift Digit7'])
  })

  it.each([
    ['ch', '[]{}\\|~#€$', 'dead'],
    ['de', '[]{}\\|~#€$', ''],
  ] as const)('finds what programs need on a keyboard for %s', (layout, text, dead) => {
    const where = {
      ch: [
        ...['AltGr BracketLeft', 'AltGr BracketRight', 'AltGr Quote', 'AltGr Backslash'],
        ...['AltGr IntlBackslash', 'AltGr Digit7', 'AltGr Equal', 'AltGr Digit3', 'AltGr KeyE'],
        'Backslash',
      ],
      de: [
        ...['AltGr Digit8', 'AltGr Digit9', 'AltGr Digit7', 'AltGr Digit0', 'AltGr Minus'],
        ...['AltGr IntlBackslash', 'AltGr BracketRight', 'Backslash', 'AltGr KeyE', 'Shift Digit4'],
      ],
    }
    expect(typed(text, layout).map((key) => key.replace(/ dead$/, ''))).toEqual(where[layout])
    expect(typed('~', layout)[0]?.endsWith('dead')).toBe(dead === 'dead')
  })

  it('has every letter of a normal text on each of them', () => {
    const all = Array.from({ length: 95 }, (_, i) => String.fromCodePoint(32 + i)).join('')
    for (const layout of layouts) expect(pressesFor(`${all}\n\t`, layout).missing).toEqual([])
  })

  it('says for what there is no key', () => {
    expect(pressesFor('für 👋 für', 'us').missing).toEqual(['ü', '👋'])
    expect(pressesFor('a\r\nb', 'us').presses).toHaveLength(3)
  })
})

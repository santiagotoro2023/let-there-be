import { describe, expect, it } from 'vitest'
import { pressedKeys } from './pressed'

const press = (key: string, held: Partial<KeyboardEvent> = {}, before = '') =>
  pressedKeys({ ...{ ctrlKey: false, metaKey: false, altKey: false }, ...held, key }, before)

describe('keys for a shortcut', () => {
  it('are one key, one with Ctrl or Alt, or G and one more', () => {
    expect(press('J')).toBe('j')
    expect(press('J', { ctrlKey: true })).toBe('ctrl j')
    expect(press('j', { metaKey: true })).toBe('ctrl j')
    expect(press('ArrowUp')).toBeUndefined()
    expect(press('n', { altKey: true })).toBe('alt n')
    expect(press('g')).toBe('g')
    expect(press('v', {}, 'g')).toBe('g v')
    // Changed one's mind.
    expect(press('v', {}, 'j')).toBe('v')
  })

  it('leave to the dialog and to the browser what is theirs', () => {
    for (const key of ['Tab', 'Enter', 'Escape', ' ', 'Shift', 'Dead']) {
      expect(press(key)).toBeUndefined()
    }
    for (const key of 'cvxzwt') expect(press(key, { ctrlKey: true })).toBeUndefined()
  })

  it('takes a character that needs AltGr as that character', () => {
    expect(press('#', { ctrlKey: true, altKey: true })).toBe('#')
  })
})

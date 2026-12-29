import { describe, expect, it } from 'vitest'
import { keyOf, shownKeys } from './keys'
import { startPath } from './places'

const with_ = (keys: Record<string, string>, singleKeys = true) => ({ keys, singleKeys })

describe('keys of an action', () => {
  it('are ours until somebody chooses others or none', () => {
    expect(keyOf('search', 'ctrl k', with_({}))).toBe('ctrl k')
    expect(keyOf('search', 'ctrl k', with_({ search: 'alt s' }))).toBe('alt s')
    expect(keyOf('search', 'ctrl k', with_({ search: '' }))).toBeUndefined()
    expect(keyOf('go:app:7', undefined, with_({}))).toBeUndefined()
  })

  it('do nothing else once they are given to something else', () => {
    const now = with_({ 'go:media': 'ctrl k' })
    expect(keyOf('search', 'ctrl k', now)).toBeUndefined()
    expect(keyOf('go:media', 'g e', now)).toBe('ctrl k')
  })

  it('without Ctrl or Alt can be switched off', () => {
    expect(keyOf('pageSearch', '/', with_({}, false))).toBeUndefined()
    expect(keyOf('home', 'g h', with_({}, false))).toBeUndefined()
    expect(keyOf('search', 'ctrl k', with_({}, false))).toBe('ctrl k')
  })

  it('show as on the keyboard', () => {
    expect(shownKeys('ctrl k')).toEqual(['Ctrl', 'K'])
    expect(shownKeys('g ,')).toEqual(['G', ','])
    expect(shownKeys(undefined)).toBeUndefined()
  })
})

describe('what opens first', () => {
  it('is Home when the app is gone', () => {
    expect(startPath('home', [])).toBe('/')
    expect(startPath('alerts', [])).toBe('/alerts')
    expect(startPath('app:a1', [{ id: 'a1' }])).toBe('/a/a1')
    expect(startPath('app:a1', [])).toBe('/')
    expect(startPath('//evil.example', [])).toBe('/')
  })
})

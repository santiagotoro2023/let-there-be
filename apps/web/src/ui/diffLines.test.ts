import { describe, expect, it } from 'vitest'
import { diffLines } from './diffLines'

const signs = { same: ' ', added: '+', removed: '-' }
const show = (before: string, after: string) =>
  diffLines(before, after).map(({ kind, text }) => signs[kind] + text)

describe('diffLines', () => {
  it('finds nothing where nothing changed', () => {
    expect(show('a\nb', 'a\nb')).toEqual([' a', ' b'])
  })

  it('shows the old line before the new one', () => {
    expect(show('a\nold\nc', 'a\nnew\nc')).toEqual([' a', '-old', '+new', ' c'])
  })

  it('counts lines on both sides', () => {
    expect(diffLines('a\nc', 'a\nb\nc').at(-1)).toEqual({
      kind: 'same',
      text: 'c',
      before: 2,
      after: 3,
    })
  })

  it('gives back both texts completely', () => {
    const before = 'one\ntwo\nthree\nfour'
    const after = 'zero\ntwo\nfour\nfive'
    const lines = diffLines(before, after)
    const side = (without: string) =>
      lines
        .filter(({ kind }) => kind !== without)
        .map(({ text }) => text)
        .join('\n')
    expect(side('added')).toBe(before)
    expect(side('removed')).toBe(after)
  })
})

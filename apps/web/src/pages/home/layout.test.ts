import { describe, expect, it } from 'vitest'
import { readLayout, toStore } from './layout'

describe('readLayout', () => {
  it('takes nothing from nonsense', () => {
    expect(readLayout(null)).toBeUndefined()
    expect(readLayout('nonsense')).toBeUndefined()
  })

  it('leaves out what is unknown or there twice', () => {
    const recent = { id: 'recent', size: { w: 2, h: 2 } }
    expect(readLayout([recent, { id: 'weather' }, {}, recent])).toEqual([
      { ...recent, kind: 'recent' },
    ])
  })

  it('corrects a size the widget does not have', () => {
    expect(readLayout([{ id: 'recent', size: { w: 9, h: 9 } }])).toEqual([
      { id: 'recent', kind: 'recent', size: { w: 2, h: 2 } },
    ])
  })

  it('an emptied Home stays empty', () => {
    expect(readLayout([])).toEqual([])
  })

  it('keeps several notes apart, each with its text', () => {
    const notes = ['note:a', 'note:b'].map((id) => ({
      ...{ id, size: { w: 2, h: 1 }, settings: { text: id } },
    }))
    expect(readLayout(notes)?.map(({ kind, settings }) => [kind, settings?.text])).toEqual([
      ['note', 'note:a'],
      ['note', 'note:b'],
    ])
  })

  it('gives back what it does not know when it saves', () => {
    const weather = { id: 'weather:1', size: { w: 2 as const, h: 1 as const } }
    const note = { id: 'note:a', size: { w: 2 as const, h: 1 as const }, settings: { text: 'x' } }
    expect(toStore(readLayout([weather, note]) ?? [], [weather, note])).toEqual([note, weather])
  })
})

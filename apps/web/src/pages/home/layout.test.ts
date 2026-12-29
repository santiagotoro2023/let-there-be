import { describe, expect, it } from 'vitest'
import { readLayout } from './layout'

describe('readLayout', () => {
  it('takes nothing from nonsense', () => {
    expect(readLayout(null)).toBeUndefined()
    expect(readLayout('nonsense')).toBeUndefined()
  })

  it('leaves out what is unknown or there twice', () => {
    const recent = { id: 'recent', size: { w: 2, h: 2 } }
    expect(readLayout([recent, { id: 'weather' }, {}, recent])).toEqual([recent])
  })

  it('corrects a size the widget does not have', () => {
    expect(readLayout([{ id: 'recent', size: { w: 9, h: 9 } }])).toEqual([
      { id: 'recent', size: { w: 2, h: 2 } },
    ])
  })

  it('an emptied Home stays empty', () => {
    expect(readLayout([])).toEqual([])
  })
})

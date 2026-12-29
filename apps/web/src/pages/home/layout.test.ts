import { describe, expect, it } from 'vitest'
import { readLayout } from './layout'

describe('readLayout', () => {
  it('takes nothing from nonsense', () => {
    expect(readLayout(null)).toBeUndefined()
    expect(readLayout('nonsense')).toBeUndefined()
  })

  it('leaves out what is unknown or there twice', () => {
    const load = { id: 'load', size: { w: 2, h: 2 } }
    expect(readLayout([load, { id: 'weather' }, {}, load])).toEqual([load])
  })

  it('corrects a size the widget does not have', () => {
    expect(readLayout([{ id: 'load', size: { w: 9, h: 9 } }])).toEqual([
      { id: 'load', size: { w: 2, h: 2 } },
    ])
  })

  it('an emptied Home stays empty', () => {
    expect(readLayout([])).toEqual([])
  })
})

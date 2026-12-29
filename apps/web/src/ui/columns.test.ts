import { describe, expect, it } from 'vitest'
import { isShown, ordered, show, type Arrangement } from './columns'

const columns = ['name', 'role', 'groups', 'seen'].map((id) => ({ id }))
const ids = (order?: string[]) => ordered(columns, { order }).map(({ id }) => id)

describe('columns of a table', () => {
  it('stand as somebody has put them, the first always first', () => {
    expect(ids()).toEqual(['name', 'role', 'groups', 'seen'])
    expect(ids(['seen', 'role', 'groups'])).toEqual(['name', 'seen', 'role', 'groups'])
    expect(ids(['seen', 'name'])).toEqual(['name', 'seen', 'role', 'groups'])
  })

  it('come last when they are new, and what is gone is no harm', () => {
    expect(ids(['gone', 'groups'])).toEqual(['name', 'groups', 'role', 'seen'])
    expect(ordered([], { order: ['role'] })).toEqual([])
  })

  it('can be hidden, except for the first', () => {
    const hidden = { hidden: ['name', 'role'] }
    const shown = columns.filter((column, place) => isShown(hidden, column, place))
    expect(shown.map(({ id }) => id)).toEqual(['name', 'groups', 'seen'])
  })

  it('show and hide again, also those that nobody sees at first', () => {
    const extra = { id: 'address', extra: true }
    const role = { id: 'role' }
    let now: Arrangement = {}
    const both = () => [role, extra].map((column) => isShown(now, column, 1))
    expect(both()).toEqual([true, false])
    now = show(show(now, extra, true), role, false)
    expect(both()).toEqual([false, true])
    now = show(show(now, extra, false), role, true)
    expect(now).toEqual({ hidden: [], shown: [] })
  })
})

import { describe, expect, it } from 'vitest'
import { withList } from './lists'

describe('what is kept of a list', () => {
  it('is only what somebody has chosen', () => {
    const users = withList({}, 'users', { hidden: ['role'], order: [], widths: {} })
    expect(users).toEqual({ users: { hidden: ['role'] } })
    expect(withList(users ?? {}, 'users', { sort: { id: 'name', desc: true } })).toEqual({
      users: { hidden: ['role'], sort: { id: 'name', desc: true } },
    })
  })

  it('is nothing once everything is back to default, and other lists stay', () => {
    expect(withList({ users: { hidden: ['role'] } }, 'users', { hidden: [] })).toBeNull()
    const both = { users: { hidden: ['role'] }, activity: { hidden: ['person'] } }
    expect(withList(both, 'users', { hidden: undefined })).toEqual({ activity: both.activity })
  })
})

import { describe, expect, it } from 'vitest'
import { may, mayGive, seesApp, type Demand, type Grant, type Rights } from './rights.ts'

const grant = (change: Partial<Grant>): Grant => ({
  id: 'g',
  roleId: 'r',
  groupId: null,
  userId: null,
  app: 'pve',
  area: null,
  action: 'see',
  object: null,
  effect: 'allow',
  ...change,
})
const member = (...grants: Partial<Grant>[]): Rights => ({
  base: 'member',
  grants: grants.map(grant),
})
const admin = (...grants: Partial<Grant>[]): Rights => ({ ...member(...grants), base: 'admin' })

const see: Demand = { app: 'pve', area: 'guest', need: 'see', objects: ['vm:102', 'tag:web'] }
const start: Demand = { ...see, need: 'use', action: 'start' }
const remove: Demand = { ...see, need: 'manage', action: 'delete' }
const answers = (rights: Rights) => [see, start, remove].map((demand) => may(rights, demand))

describe('SECURITY 4: a right', () => {
  it.each([
    ['nothing', member(), [false, false, false]],
    ['See', member({ action: 'see' }), [true, false, false]],
    ['Use', member({ action: 'use' }), [true, true, false]],
    ['Manage', member({ action: 'manage' }), [true, true, true]],
    ['one action, which shows its thing', member({ action: 'start' }), [true, true, false]],
    ['another app', member({ app: 'other', action: 'manage' }), [false, false, false]],
    ['another area', member({ area: 'storage', action: 'manage' }), [false, false, false]],
    ['this area', member({ area: 'guest', action: 'use' }), [true, true, false]],
    ['this machine', member({ object: 'vm:102', action: 'use' }), [true, true, false]],
    ['a tag it has', member({ object: 'tag:web', action: 'use' }), [true, true, false]],
    ['another machine', member({ object: 'vm:103', action: 'manage' }), [false, false, false]],
    ['two that add up', member({}, { action: 'start' }), [true, true, false]],
    ['an admin', admin(), [true, true, true]],
  ])('of %s', (_name, rights, expected) => {
    expect(answers(rights)).toEqual(expected)
  })

  it.each([
    ['see', [false, false, false]],
    ['use', [true, false, false]],
    ['manage', [true, true, false]],
    ['start', [true, false, true]],
  ])('"never %s" beats what role and groups allow', (action, expected) => {
    const never = { action, effect: 'never' } as const
    expect(answers(member({ action: 'manage' }, never))).toEqual(expected)
    expect(answers(admin(never))).toEqual(expected)
    expect(answers({ base: 'owner', grants: [grant(never)] })).toEqual([true, true, true])
  })
})

describe('SECURITY 4: an app exists', () => {
  it.each([
    ['not without a right', member(), false],
    ['with one thing in it', member({ object: 'vm:102' }), true],
    ['not with a right for another app', member({ app: 'other' }), false],
    ['not if it is forbidden', member({}, { effect: 'never' }), false],
    [
      'not if all that is allowed is forbidden too',
      member({ object: 'vm:1' }, { object: 'vm:1', effect: 'never' }),
      false,
    ],
    ['for an admin', admin(), true],
    ['not for an admin who may never see it', admin({ effect: 'never' }), false],
    ['for an admin who may not see one machine', admin({ object: 'vm:1', effect: 'never' }), true],
  ])('%s', (_name, rights, expected) => {
    expect(seesApp(rights, 'pve')).toBe(expected)
  })
})

describe('SECURITY 4: giving', () => {
  const never = { area: 'guest', action: 'delete', effect: 'never' } as const
  it.each([
    ['everything', admin(), {}, true],
    ['the whole with something forbidden in it', admin(never), { action: 'manage' }, false],
    ['the forbidden thing', admin(never), { area: 'guest', action: 'delete' }, false],
    ['another area', admin(never), { area: 'storage', action: 'manage' }, true],
    ['seeing', admin(never), { action: 'see' }, true],
    ['another app', admin(never), { app: 'other', action: 'manage' }, true],
    ['a prohibition', admin(never), { ...never }, true],
  ])('%s', (_name, rights, given, expected) => {
    expect(mayGive(rights, grant(given))).toBe(expected)
  })
})

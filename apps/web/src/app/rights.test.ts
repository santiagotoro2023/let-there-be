import type { Grant } from '@let-there-be/shared'
import { expect, it } from 'vitest'
import { levelOf, reasonFor } from './rights'

const grant = (change: Partial<Grant>): Grant => ({
  ...{ id: 'x', roleId: null, groupId: null, userId: null, app: 'jellyfin' },
  ...{ area: null, action: 'see', object: null, effect: 'allow' },
  ...change,
})
const grants = [
  grant({ roleId: 'member' }),
  grant({ groupId: 'family', action: 'use' }),
  grant({ groupId: 'family', action: 'manage', area: 'library' }),
  grant({ userId: 'anna', app: 'immich', action: 'manage' }),
  grant({ roleId: 'member', app: 'proxmox', effect: 'never' }),
]
const anna = { id: 'anna', roleId: 'member', groupIds: ['family'] }

it('a shortcut is only what covers the whole app', () => {
  expect(levelOf(grants, { groupId: 'family' }, 'jellyfin')).toBe('use')
  expect(levelOf(grants, { roleId: 'member' }, 'proxmox')).toBe('none')
})

it('the largest right counts, with its reason', () => {
  expect(reasonFor(anna, { base: 'member' }, grants, 'jellyfin')).toEqual({
    level: 'use',
    from: { kind: 'group', id: 'family' },
  })
  expect(reasonFor(anna, { base: 'member' }, grants, 'immich').from.kind).toBe('person')
  expect(reasonFor(anna, { base: 'admin' }, [], 'immich').level).toBe('manage')
  expect(reasonFor(anna, { base: 'guest' }, [], 'immich').level).toBe('none')
})

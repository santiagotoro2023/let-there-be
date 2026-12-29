import { expect, it } from 'vitest'
import { detour } from './gate'

it.each([
  ['setup', '/', false, '/setup/language'],
  ['setup', '/sign-in', false, '/setup/language'],
  ['setup', '/setup/account', false, undefined],
  ['setup', '/setup/factor', false, '/setup/language'],
  ['signed_out', '/settings/users', false, '/sign-in'],
  ['signed_out', '/setup/language', false, '/sign-in'],
  ['signed_out', '/setup/account', true, undefined],
  ['signed_out', '/setup/factor', true, '/sign-in'],
  ['signed_out', '/invitation', false, undefined],
  ['signed_out', '/sign-in/back', false, undefined],
  ['code', '/', false, '/sign-in'],
  ['factor', '/', false, '/setup/factor'],
  ['factor', '/sign-in', false, '/setup/factor'],
  ['signed_in', '/sign-in', false, '/'],
  ['signed_in', '/a/jellyfin', false, undefined],
] as const)('%s at %s', (state, path, hasInvitation, goal) => {
  expect(detour({ state }, path, hasInvitation)).toBe(goal)
})

import { expect, it } from 'vitest'
import { isNear } from './embedding'

it('proposes to embed only where a sign-in can work inside a frame', () => {
  const own = { protocol: 'https:', hostname: 'home.example.ch' }
  expect(isNear('https://films.example.ch/web/', own)).toBe(true)
  expect(isNear('https://home.example.ch:8443/', own)).toBe(true)
  expect(isNear('http://films.example.ch/', own)).toBe(false)
  expect(isNear('https://films.example.org/', own)).toBe(false)
  expect(isNear('https://10.0.0.12/', own)).toBe(false)
  expect(isNear('http://10.0.0.12:81/', { protocol: 'http:', hostname: '10.0.0.12' })).toBe(true)
  expect(isNear('http://10.1.0.12/', { protocol: 'http:', hostname: '10.0.0.12' })).toBe(false)
})

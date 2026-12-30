import type { WebCertificate } from '@let-there-be/shared'
import { expect, test } from 'vitest'
import { covers, fitting, shortName } from './certificates'

const one = (names: string[], days: number): WebCertificate => ({
  ...{ name: names[0] ?? '', chain: '', key: '', how: 'dns', names, issuer: '', from: '' },
  ...{ until: new Date(Date.now() + days * 86_400_000).toISOString(), sites: [] },
  ...{ problem: '', tried: null, isLate: false },
})

test('a star holds for one name in front of it', () => {
  const star = one(['*.example.ch'], 1)
  expect(covers(star, 'docs.example.ch')).toBe(true)
  expect(covers(star, 'example.ch')).toBe(false)
  expect(covers(star, 'a.docs.example.ch')).toBe(false)
  expect(covers(star, 'docs.example.com')).toBe(false)
  expect(covers(star, '*.example.ch')).toBe(true)
})

test('a site gets the one that holds for all of its names and lasts longest', () => {
  const both = one(['example.ch', '*.example.ch'], 30)
  const longer = one(['*.example.ch'], 80)
  const over = one(['example.ch', '*.example.ch'], -1)
  const all = [over, both, longer]
  expect(fitting(all, ['docs.example.ch'])).toBe(longer)
  expect(fitting(all, ['docs.example.ch', 'example.ch'])).toBe(both)
  expect(fitting(all, ['example.com'])).toBeUndefined()
  expect(fitting(all, [])).toBeUndefined()
})

test('it is kept under its first name, and nothing is written over', () => {
  expect(shortName(['*.example.ch', 'example.ch'], [])).toBe('example.ch')
  expect(shortName(['example.ch'], ['example.ch', 'example.ch-2'])).toBe('example.ch-3')
})

import { expect, test } from 'vitest'
import { readDate, writeDate } from './dateText'

test('writes Swiss and British', () => {
  expect(writeDate('de-CH', '2026-01-04')).toBe('04.01.2026')
  expect(writeDate('en-GB', '2026-01-04')).toBe('04/01/2026')
})

test('reads what people type, day first', () => {
  for (const text of ['4.1.2026', '04.01.2026', '4/1/2026', '4-1-26', '4. 1. 2026', '2026-01-04']) {
    expect(readDate(text), text).toBe('2026-01-04')
  }
  expect(readDate('29.2.2024')).toBe('2024-02-29')
})

test('refuses what is no day', () => {
  for (const text of [
    '',
    '4.1.',
    '31.2.2026',
    '29.2.2026',
    '1.13.2026',
    '4.1.026',
    'morgen',
    '0.1.2026',
  ]) {
    expect(readDate(text), text).toBeUndefined()
  }
})

import { describe, expect, it } from 'vitest'
import { agoIn } from './format'

describe('agoIn', () => {
  it('counts minutes, then hours', () => {
    expect(agoIn('en-GB', 4)).toBe('4 minutes ago')
    expect(agoIn('de-CH', 4)).toBe('vor 4 Minuten')
    expect(agoIn('en-GB', 59.4)).toBe('59 minutes ago')
    expect(agoIn('en-GB', 119)).toBe('1 hour ago')
  })

  it('writes a date after 24 hours', () => {
    expect(agoIn('de-CH', 24 * 60)).toMatch(/^\d{1,2}\.\d{1,2}\.\d{4}$/)
  })
})

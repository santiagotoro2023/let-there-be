import { describe, expect, it } from 'vitest'
import { defaults, readPreferences } from './preferences'

describe('stored preferences', () => {
  it('nothing stored gives the defaults', () => {
    expect(readPreferences(null)).toEqual(defaults)
  })

  it('keeps what is valid and drops the rest', () => {
    expect(
      readPreferences({ accent: '#12ab9f', density: 'huge', panelWidth: 9000, unknown: 1 }),
    ).toEqual({ ...defaults, accent: '#12ab9f' })
  })

  it('does not accept a made-up accent or picture', () => {
    expect(readPreferences({ accent: 'mauve', background: 'beach' })).toEqual(defaults)
  })
})

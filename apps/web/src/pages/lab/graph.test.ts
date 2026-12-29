import { describe, expect, it } from 'vitest'
import { neededBy, stopsWith, type Thing } from './graph'

const things: Thing[] = [
  { id: 'address', name: 'films.example.ch', column: 2, needs: ['gateway', 'app'] },
  { id: 'gateway', name: 'NGINX', column: 1, needs: ['small'] },
  { id: 'app', name: 'Jellyfin', column: 3, needs: ['large', 'media'] },
  { id: 'small', name: 'gateway', column: 4, needs: ['host'] },
  { id: 'large', name: 'apps-01', column: 4, needs: ['host'] },
  { id: 'media', name: 'media', column: 5, needs: [] },
  { id: 'host', name: 'pve', column: 5, needs: [] },
]

describe('the map', () => {
  it('finds everything an app needs, also behind its machine', () => {
    expect([...neededBy(things, 'app')].sort()).toEqual(['host', 'large', 'media'])
  })

  it('finds everything that stops with a machine', () => {
    expect([...stopsWith(things, 'small')].sort()).toEqual(['address', 'gateway'])
    expect(stopsWith(things, 'host').size).toBe(5)
  })

  it('survives a circle', () => {
    const circle: Thing[] = [
      { id: 'a', name: 'a', column: 0, needs: ['b'] },
      { id: 'b', name: 'b', column: 1, needs: ['a'] },
    ]
    expect([...neededBy(circle, 'a')]).toEqual(['b'])
  })
})

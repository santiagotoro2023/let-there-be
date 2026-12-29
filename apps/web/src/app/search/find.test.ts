import { describe, expect, it } from 'vitest'
import { find, most, type Entry } from './find'

const entry = (title: string, second?: string): Entry => ({
  id: title,
  title,
  icon: 'file',
  ...(second && { second }),
})
const titles = (entries: readonly Entry[], query: string) =>
  find(entries, query).map(({ title }) => title)

describe('find', () => {
  it('finds nothing without a word', () => {
    expect(find([entry('Home')], '  ')).toEqual([])
  })

  it('does not care about accents and capitals', () => {
    expect(titles([entry('Übersicht')], 'ubers')).toEqual(['Übersicht'])
  })

  it('wants every word, wherever it stands', () => {
    const all = [entry('Stromrechnung', 'Stadtwerke'), entry('Mietvertrag', 'Verwaltung')]
    expect(titles(all, 'stadt strom')).toEqual(['Stromrechnung'])
  })

  it('puts what starts with the word first', () => {
    const all = [entry('My maps'), entry('Bitmap'), entry('Map')]
    expect(titles(all, 'map')).toEqual(['Map', 'My maps', 'Bitmap'])
  })

  it('looks at every word, not only at the first', () => {
    const all = [entry('App 0', 'localhost:4717'), entry('App 17'), entry('App 70'), entry('App 7')]
    expect(titles(all, 'app 7')).toEqual(['App 7', 'App 70', 'App 17', 'App 0'])
  })

  it('offers to do something to a thing only when that is typed', () => {
    const all = [{ ...entry('Restart: build-01'), verb: 'Restart' }]
    expect(titles(all, 'build')).toEqual([])
    expect(titles(all, 'restart')).toEqual(['Restart: build-01'])
    expect(titles(all, 'build rest')).toEqual(['Restart: build-01'])
  })

  it('stops after a few', () => {
    const all = Array.from({ length: 20 }, (_, index) => entry(`Page ${String(index)}`))
    expect(find(all, 'page')).toHaveLength(most)
  })
})

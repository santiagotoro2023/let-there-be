import { expect, it } from 'vitest'
import { pictureIds, pictureOf } from './pictures'

it('shows every picture in turn, one a day, and the same all day', () => {
  const days = pictureIds.map((_, day) => pictureOf('daily', new Date(2027, 1, 25 + day, 0, 0, 1)))
  expect(new Set(days).size).toBe(pictureIds.length)
  expect(pictureOf('daily', new Date(2027, 1, 25, 23, 59))).toBe(days[0])
})

it('leaves a chosen picture alone', () => {
  expect(pictureOf('nave')).toBe('nave')
  expect(pictureOf('none')).toBeUndefined()
})

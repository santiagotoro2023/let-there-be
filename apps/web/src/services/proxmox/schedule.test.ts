import { expect, it } from 'vitest'
import { readSchedule, writeSchedule } from './schedule'

it.each([
  ['02:00', { how: 'daily', time: '02:00' }],
  ['mon..fri 22:30', { how: 'workdays', time: '22:30' }],
  ['sat 03:00', { how: 'weekly', day: 'sat', time: '03:00' }],
  ['*-01 04:15', { how: 'monthly', time: '04:15' }],
  ['*:00', { how: 'hourly' }],
  ['mon,wed 21:00', { how: 'own', text: 'mon,wed 21:00' }],
  ['*/30', { how: 'own', text: '*/30' }],
  ['', { how: 'own', text: '' }],
] as const)('reads and writes "%s"', (text, schedule) => {
  expect(readSchedule(text)).toEqual(schedule)
  expect(writeSchedule(schedule)).toBe(text)
})

it.each([
  ['1:05', '01:05'],
  ['mon-fri 7:00', 'mon..fri 07:00'],
  ['*-*-1 02:00', '*-01 02:00'],
  ['hourly', '*:00'],
  ['weekly', 'mon 00:00'],
  ['25:00', '25:00'],
])('understands "%s" too', (text, same) => {
  expect(writeSchedule(readSchedule(text))).toBe(same)
})

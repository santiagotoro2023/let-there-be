import type { HostCard } from '@let-there-be/shared'
import { expect, test } from 'vitest'
import { byUse, proposed } from './cardOrder'

const card = (slot: string, code: string): HostCard => ({
  ...{ node: 'home', slot, code, name: '', ready: true, mapping: slot },
  ...{ beside: [], machines: [] },
})
const intel = card('0000:00:02', '8086:a780')
const nvidia = card('0000:01:00', '10de:2684')
const amd = card('0000:03:00', '1002:744c')

test('the card that helps Ollama most comes first, wherever it sits', () => {
  expect(byUse([intel, amd, nvidia])).toEqual([nvidia, amd, intel])
  expect(proposed([intel, amd])).toBe(amd)
})

test('one that the host may need for its screen is not proposed', () => {
  expect(proposed([intel])).toBeUndefined()
  expect(proposed([])).toBeUndefined()
})

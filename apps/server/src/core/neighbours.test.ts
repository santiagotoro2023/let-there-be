import { expect, it } from 'vitest'
import { candidates, findFree } from './neighbours.ts'

it('looks for an address from the top of a network, never at its ends', () => {
  const found = candidates('192.168.1.10/24', ['192.168.1.249'])
  expect(found.slice(0, 2)).toEqual(['192.168.1.250', '192.168.1.248'])
  expect(candidates('192.168.1.10/29', [])).toEqual([])
  expect(candidates('10.0.4.7/16', [])[0]).toBe('10.0.0.250')
  expect(candidates('192.168.1.200/25', [])[0]).toBe('192.168.1.250')
})

it('proposes the first that nobody uses', async () => {
  const used = ['192.168.1.250', '192.168.1.249']
  const taken = (address: string) => Promise.resolve(used.includes(address))
  expect(await findFree('192.168.1.10/24', [], taken)).toBe('192.168.1.248')
  expect(await findFree('192.168.1.10/24', [], () => Promise.resolve(true))).toBeUndefined()
})

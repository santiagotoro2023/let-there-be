import { describe, expect, it } from 'vitest'
import { fileNameFor, fileNameOf, readySystems, userFor } from './images'

describe('ready systems', () => {
  it('have a name that Proxmox takes as a disk, and their own user', () => {
    for (const { file, user } of readySystems) {
      expect(file).toMatch(/^[\w.-]+\.qcow2$/)
      expect([file, userFor(file)]).toEqual([file, user])
    }
    expect(userFor('something-else.qcow2')).toBe('admin')
  })

  it('get their name from the address', () => {
    expect(fileNameFor('https://example.org/a/noble server.img?x=1', 'disk')).toBe(
      'noble-server.qcow2',
    )
    expect(fileNameFor('https://example.org/debian.iso', 'disc')).toBe('debian.iso')
    expect(fileNameFor('not an address', 'disc')).toBe('')
  })
})

it('looks into a .img before it says what it is', async () => {
  const file = (name: string, ...bytes: number[]) => new File([new Uint8Array(bytes)], name)
  expect(await fileNameOf(file('Alpine 3.img', 0x51, 0x46, 0x49, 0xfb, 0), 'disk')).toBe(
    'Alpine-3.qcow2',
  )
  expect(await fileNameOf(file('sd-card.img', 0, 0, 0, 0), 'disk')).toBe('sd-card.raw')
  expect(await fileNameOf(file('memtest.img', 0, 0, 0, 0), 'disc')).toBe('memtest.img')
})

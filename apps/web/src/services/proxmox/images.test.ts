import { describe, expect, it } from 'vitest'
import { fileNameFor, readySystems, userFor } from './images'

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

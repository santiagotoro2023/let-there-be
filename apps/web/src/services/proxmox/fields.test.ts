import type { HostField, MachineSetting } from '@let-there-be/shared'
import { describe, expect, it } from 'vitest'
import {
  disksIn,
  fieldFor,
  freeKey,
  groupOf,
  readParts,
  shownValue,
  sizeInWords,
  writeParts,
  wrongIn,
} from './fields'

const plain = { text: '', needed: false, secret: false, many: false } as const
const net: HostField = {
  ...{ ...plain, name: 'net', type: 'parts', many: true },
  parts: [
    { ...plain, name: 'bridge', type: 'text' },
    { ...plain, name: 'macaddr', type: 'text' },
    { ...plain, name: 'model', type: 'choice', choices: ['e1000', 'virtio'], first: true },
    { ...plain, name: 'tag', type: 'whole', min: 1, max: 4094 },
  ],
}
const setting = (key: string, value: string | null): MachineSetting => ({
  ...{ key, value, pending: null, leaving: false },
})

describe('the settings of a machine', () => {
  it('read a network card in its short form, and write what the host understands', () => {
    const values = readParts(net, 'virtio=BC:24:11:00:00:01,bridge=vmbr0,tag=20')
    const expected = { model: 'virtio', macaddr: 'BC:24:11:00:00:01', bridge: 'vmbr0', tag: '20' }
    expect(values).toEqual(expected)
    expect(writeParts(net, { ...values, tag: '' })).toBe(
      'virtio,macaddr=BC:24:11:00:00:01,bridge=vmbr0',
    )
  })

  it('keep parts that nobody describes', () => {
    expect(writeParts(net, readParts(net, 'virtio,queues=4'))).toBe('virtio,queues=4')
  })

  it('keep a value that has an equals sign in it', () => {
    expect(readParts(net, 'virtio,bridge=a=b').bridge).toBe('a=b')
  })

  it('find what is wrong before the host does', () => {
    expect(wrongIn(net, 'virtio,tag=5000')).toBe('range')
    expect(wrongIn(net, 'virtio,tag=many')).toBe('whole')
    expect(wrongIn(net, 'virtio,tag=20')).toBeUndefined()
    expect(wrongIn({ ...plain, name: 'x', type: 'number' }, '0.5')).toBeUndefined()
    expect(wrongIn({ ...plain, name: 'x', type: 'text', needed: true }, '')).toBe('needed')
  })

  it('know which field a line belongs to, and the next free name', () => {
    const vga: HostField = { ...plain, name: 'vga', type: 'text' }
    expect(fieldFor([net, vga], 'net3')).toBe(net)
    expect(fieldFor([net, vga], 'vga')).toBe(vga)
    expect(fieldFor([net, vga], 'net')?.name).toBe('net')
    expect(fieldFor([net, vga], 'scsi0')).toBeUndefined()
    expect(freeKey(net, [setting('net0', ''), setting('net2', '')])).toBe('net1')
    expect(freeKey(vga, [])).toBe('vga')
    expect([groupOf('net'), groupOf('something-new')]).toEqual(['network', 'expert'])
  })

  it('list disks, but no discs and no empty drives', () => {
    const disks = disksIn([
      setting('scsi0', 'local-lvm:vm-100-disk-0,size=32G'),
      setting('ide2', 'local:iso/debian.iso,media=cdrom'),
      setting('scsi1', null),
      setting('unused0', 'local-lvm:vm-100-disk-1'),
      setting('mp0', 'tank:subvol-1,mp=/srv,size=8G'),
      setting('scsihw', 'virtio-scsi-single'),
    ])
    expect(disks.map(({ key }) => key)).toEqual(['scsi0', 'unused0', 'mp0'])
    expect(disks[2]).toMatchObject({ storage: 'tank', size: '8G', mount: '/srv', unused: false })
  })

  it('show keys as they are typed', () => {
    expect(shownValue('sshkeys', 'ssh-ed25519%20AAAA%20me%0A')).toBe('ssh-ed25519 AAAA me')
    expect(shownValue('sshkeys', '100%')).toBe('100%')
    expect(shownValue('name', 'a%20b')).toBe('a%20b')
    expect([sizeInWords('32G'), sizeInWords('528K'), sizeInWords('?')]).toEqual([
      '32\u00a0GiB',
      '528\u00a0KiB',
      '?',
    ])
  })
})

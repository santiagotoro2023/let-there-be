import { randomBytes } from 'node:crypto'
import { defaultNetworks } from '@let-there-be/shared'
import { describe, expect, it } from 'vitest'
import { sourceOf } from './attempts.ts'
import { hashPassword, isCommon, isGoodEnough, isPassword } from './passwords.ts'
import { Vault } from './vault.ts'
import { zoneOf } from './zones.ts'

describe('SECURITY 6: the vault', () => {
  const vault = new Vault(randomBytes(32))
  const sealed = vault.seal('hunter2', 'connection-1', 'password', 'anna')

  it('gives back what was put in, and shows nothing of it', () => {
    expect(vault.open(sealed, 'connection-1', 'password', 'anna')).toBe('hunter2')
    expect(sealed.toString('latin1')).not.toContain('hunter2')
  })

  it('uses a new nonce each time', () => {
    const again = vault.seal('hunter2', 'connection-1', 'password', 'anna')
    expect(again.subarray(0, 12).equals(sealed.subarray(0, 12))).toBe(false)
  })

  it.each([
    [['connection-2', 'password', 'anna']],
    [['connection-1', 'password', 'marco']],
    [['connection-1', 'token', 'anna']],
    [['connection-1passwordanna']],
  ])('does not open for %s', (place) => {
    expect(() => vault.open(sealed, ...place)).toThrow()
  })

  it('does not open after a change or with another key', () => {
    const changed = Buffer.from(sealed)
    changed[changed.length - 1] = (changed.at(-1) ?? 0) ^ 1
    expect(() => vault.open(changed, 'connection-1', 'password', 'anna')).toThrow()
    const other = new Vault(randomBytes(32))
    expect(() => other.open(sealed, 'connection-1', 'password', 'anna')).toThrow()
  })
})

describe('SECURITY 3: passwords', () => {
  it('are kept as Argon2id with 64 MiB, 3 passes and parallelism 1', async () => {
    const hash = await hashPassword('violet-lamp-on-the-roof')
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/)
    expect(await isPassword(hash, 'violet-lamp-on-the-roof')).toBe(true)
    expect(await isPassword(hash, 'violet-lamp-on-the-root')).toBe(false)
    expect(await isPassword(null, 'violet-lamp-on-the-roof')).toBe(false)
  })

  it('are refused when everybody would try them first', () => {
    // Long, without a word of the short list, and still in every collection.
    for (const known of ['1qaz2wsx3edc', 'Q1W2E3R4T5Y6']) expect(isCommon(known)).toBe(true)
    expect(isGoodEnough('1qaz2wsx3edc', 'Anna')).toBe(false)
    expect(isGoodEnough('violet-lamp', 'Anna')).toBe(false)
    expect(isGoodEnough('violet-lamp-on-the-roof', 'Anna')).toBe(true)
  })
})

describe('SECURITY 2: the zone', () => {
  const ranges = { ...defaultNetworks.ranges, vpn: ['10.8.0.0/24'] }
  const zone = (peer: string, forwardedFor?: string) =>
    zoneOf(
      { peer, client: forwardedFor ?? peer, forwarded: forwardedFor !== undefined },
      ['10.0.0.2'],
      ranges,
    )

  it.each([
    ['10.0.0.20', 'home'],
    ['::ffff:192.168.1.7', 'home'],
    ['fe80::1%eth0', 'home'],
    ['fd12::5', 'home'],
    ['10.8.0.3', 'vpn'],
    ['203.0.113.9', 'internet'],
    ['2001:db8::1', 'internet'],
    ['', 'internet'],
    ['nonsense', 'internet'],
  ])('of %s is %s', (peer, expected) => {
    expect(zone(peer)).toBe(expected)
  })

  it('behind the trusted proxy is that of the person', () => {
    expect(zone('10.0.0.2', '10.0.0.20')).toBe('home')
    expect(zone('10.0.0.2', '203.0.113.9')).toBe('internet')
  })

  it('is the internet whenever the proxy is set up wrongly', () => {
    // A proxy nobody told us about: everybody would look like the machine it runs on.
    expect(zone('10.0.0.3', '10.0.0.20')).toBe('internet')
    // The right one, but it does not say for whom it speaks.
    expect(zone('10.0.0.2')).toBe('internet')
  })
})

it('counts a whole IPv6 connection as one address', () => {
  expect(sourceOf('2001:db8:1:2:aaaa::1')).toBe(sourceOf('2001:db8:1:2:bbbb:0:0:2'))
  expect(sourceOf('2001:db8::1')).toBe('2001:db8:0:0')
  expect(sourceOf('2001:db8:1:3::1')).not.toBe(sourceOf('2001:db8:1:2::1'))
  expect(sourceOf('10.0.0.5')).toBe('10.0.0.5')
})

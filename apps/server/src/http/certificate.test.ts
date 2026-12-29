import { X509Certificate, createPrivateKey } from 'node:crypto'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { certificateFor } from './certificate.ts'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'let-there-be-test-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true })
})

it('makes a certificate that fits its key and name, and keeps it', async () => {
  const made = await certificateFor('home.example.com', dir)
  const read = new X509Certificate(made.cert)
  expect(read.checkHost('home.example.com')).toBe('home.example.com')
  expect(read.checkPrivateKey(createPrivateKey(made.key))).toBe(true)
  expect(statSync(join(dir, 'key.pem')).mode & 0o077).toBe(0)
  expect((await certificateFor('home.example.com', dir)).cert.equals(made.cert)).toBe(true)
})

it('works for an address without a name', async () => {
  const read = new X509Certificate((await certificateFor('10.0.0.5', dir)).cert)
  expect(read.checkIP('10.0.0.5')).toBe('10.0.0.5')
})

it('makes a new one when the name changes or the end is near', async () => {
  const first = await certificateFor('home.example.com', dir)
  const second = await certificateFor('lab.example.com', dir)
  expect(second.cert.equals(first.cert)).toBe(false)
  const later = new Date(Date.now() + 800 * 24 * 60 * 60 * 1000)
  expect((await certificateFor('lab.example.com', dir, later)).cert.equals(second.cert)).toBe(false)
})

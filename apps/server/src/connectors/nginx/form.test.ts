import type { SiteForm } from '@let-there-be/shared'
import { expect, test } from 'vitest'
import { fileNameOf, fileOf, formOf } from './form.ts'

const now = { folder: '/etc/nginx', version: '1.30.9', ipv6: true }
const plain: SiteForm = {
  names: ['docs.example.ch'],
  target: { scheme: 'http', host: '10.0.0.20', port: 8000 },
  ...{ websocket: true, upload: 100, allowed: [], certificate: null, forced: true, more: '' },
}
const certificate = { chain: '/etc/ssl/lab/fullchain.pem', key: '/etc/ssl/lab/privkey.pem' }
const count = (text: string, part: string) => text.split(part).length - 1

test('what was filled in comes back out of the file', () => {
  const form: SiteForm = {
    ...{ ...plain, names: ['*.home.example.ch', 'home.example.ch'], certificate },
    ...{ allowed: ['192.168.1.0/24'], more: 'add_header X-Robots-Tag "noindex";\n# }' },
  }
  expect(formOf(fileOf(form, now))).toEqual({ form, isChanged: false })
  expect(fileNameOf(form)).toBe('let-there-be-all.home.example.ch.conf')
})

test('a change by hand is noticed, wherever it is', () => {
  const text = fileOf(plain, now)
  expect(formOf(text.replace('300s', '600s'))).toEqual({ form: plain, isChanged: true })
  expect(formOf(`${text}# mine\n`)?.isChanged).toBe(true)
  expect(formOf(text.replace('"upload":100', '"upload":200'))?.isChanged).toBe(true)
  expect(formOf('server {\n    listen 80;\n}\n')).toBeUndefined()
})

test('an encrypted site sends everybody there, or stands in both places', () => {
  const forced = fileOf({ ...plain, certificate }, now)
  expect(count(forced, 'server {')).toBe(2)
  expect(forced).toContain('return 301 https://$host$request_uri;')
  const both = fileOf({ ...plain, certificate, forced: false }, now)
  expect(count(both, 'server {')).toBe(1)
  expect(both).toContain('listen 80;')
  expect(both).toContain('listen 443 ssl;')
})

test('nothing is written that this NGINX or this machine does not know', () => {
  const old = fileOf({ ...plain, certificate }, { ...now, version: '1.24.0', ipv6: false })
  expect(old).toContain('listen 443 ssl http2;')
  expect(old).not.toContain('http2 on;')
  expect(old).not.toContain('[::]')
  expect(fileOf({ ...plain, certificate }, { ...now, version: '1.25.1' })).toContain('http2 on;')
})

test('an address of version 6 gets its brackets', () => {
  const target = { scheme: 'https' as const, host: 'fd00::20', port: 8443 }
  const text = fileOf({ ...plain, target }, now)
  expect(text).toContain('proxy_pass https://[fd00::20]:8443;')
  expect(text).toContain('proxy_ssl_server_name on;')
})

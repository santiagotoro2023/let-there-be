import { expect, test } from 'vitest'
import { draftOf, formOf, mistakesIn, newDraft, readTarget } from './siteDraft'

const draft = {
  ...newDraft(['192.168.1.0/24']),
  names: 'Docs.example.ch, *.example.ch',
  target: '192.168.1.20:8000',
}

test('what somebody types becomes a site and comes back the same', () => {
  const form = formOf(draft)
  expect(form).toMatchObject({
    names: ['docs.example.ch', '*.example.ch'],
    target: { scheme: 'http', host: '192.168.1.20', port: 8000 },
    allowed: [],
  })
  expect(form && formOf(draftOf(form))).toEqual(form)
})

test('an address may be written as it stands in the browser', () => {
  expect(readTarget('https://nas.lan/')).toEqual({ scheme: 'https', host: 'nas.lan', port: 443 })
  expect(readTarget('http://[fd00::20]:81')).toEqual({ scheme: 'http', host: 'fd00::20', port: 81 })
  expect(readTarget('http://nas.lan/folder')).toBeUndefined()
  expect(readTarget('two words')).toBeUndefined()
})

test('nothing half finished goes on', () => {
  expect(formOf({ ...draft, names: '' })).toBeUndefined()
  expect(formOf({ ...draft, access: 'chosen', allowed: '' })).toBeUndefined()
  expect(formOf({ ...draft, chain: '/etc/ssl/a.pem' })).toBeUndefined()
  expect(mistakesIn({ ...draft, names: 'docs.example.ch, a_b' }).names).toBe('a_b')
})

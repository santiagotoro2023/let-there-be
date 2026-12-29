import type { InternetChecks, NetworksView } from '@let-there-be/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { isClosed } from '../core/networks.ts'
import { createSession } from '../core/sessions.ts'
import { getSetting, networkSettings, setSetting } from '../core/settings.ts'
import {
  addPerson,
  setUpOwner,
  signIn,
  startTestServer,
  stayHere,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

let server: TestServer
beforeEach(async () => {
  server = await startTestServer({ trustedProxies: ['10.0.0.2'] })
  stayHere(server)
})
afterEach(async () => {
  await server.close()
})
const viewOf = async (browser: Browser) => (await browser.get('/api/networks')).body as NetworksView

/** Signed in with everything, from the address of the test browser. */
function as(userId: string, address = '10.0.0.20'): Browser {
  const browser = server.browser(address)
  const token = createSession(server.core, {
    ...{ userId, stage: 'full', method: 'passkey', device: '', address, zone: 'home' },
  })
  browser.cookies.set('__Host-let-there-be', token)
  return browser
}

it('shows from where somebody is seen to come', async () => {
  const { browser } = await setUpOwner(server)
  const { here, networks } = await viewOf(browser)
  expect(here).toEqual({ address: '10.0.0.20', zone: 'home' })
  expect(networks.internet.open).toBe(false)
})

it('takes new ranges, and they count at once', async () => {
  const { browser } = await setUpOwner(server)
  const ranges = { home: ['10.0.0.0/24'], vpn: ['10.8.0.0/24'] }
  expect((await browser.patch('/api/networks/ranges', ranges)).status).toBe(200)
  browser.address = '10.8.0.3'
  expect((await viewOf(browser)).here.zone).toBe('vpn')
  browser.address = '10.0.1.3'
  expect((await browser.get('/api/networks')).status).toBe(403)
})

it('nobody closes the door behind themselves', async () => {
  const { browser } = await setUpOwner(server)
  const before = await viewOf(browser)
  const refused = { code: 'conflict', detail: 'locked_out' }
  const without = await browser.patch('/api/networks/ranges', { home: ['10.1.0.0/16'], vpn: [] })
  expect(without.body).toEqual(refused)
  for (const change of [
    { open: false },
    { administration: false },
    { ownerSignIn: 'never' },
    // They came with a password and a code.
    { ownerSignIn: 'passkey' },
  ]) {
    expect((await browser.patch('/api/networks/zones/home', change)).body).toEqual(refused)
  }
  expect(await viewOf(browser)).toEqual(before)
  expect((await browser.patch('/api/networks/zones/vpn', { open: false })).status).toBe(200)
  expect((await viewOf(browser)).networks.vpn.open).toBe(false)
})

it('only an owner can call a part of the internet home', async () => {
  const owner = as(await addPerson(server, 'Marco', 'owner'))
  const admin = as(await addPerson(server, 'Luca', 'admin'))
  const ranges = { home: ['10.0.0.0/8', '203.0.113.0/24'], vpn: [] }
  expect((await admin.patch('/api/networks/ranges', ranges)).body).toEqual({
    ...{ code: 'forbidden', detail: 'public_range' },
  })
  expect((await owner.patch('/api/networks/ranges', ranges)).status).toBe(200)
  // Once it is there, an admin may keep it and change the rest.
  const more = { ...ranges, vpn: ['100.64.0.0/10'] }
  expect((await admin.patch('/api/networks/ranges', more)).status).toBe(200)
  expect((await admin.patch('/api/networks/zones/vpn', { idleHours: 5 })).status).toBe(403)
})

it.each([
  ['10.0.0.0/8', true],
  ['10.0.0.0/7', false],
  ['0.0.0.0/0', false],
  ['172.32.0.0/16', false],
  ['fd12::/64', true],
  ['::/0', false],
  ['2001:db8::/48', false],
])('%s is out of reach for strangers: %s', (range, closed) => {
  expect(isClosed(range)).toBe(closed)
})

it('the internet stays closed until everything is right', async () => {
  const { browser } = await setUpOwner(server)
  await addPerson(server, 'Anna')
  const checksOf = async (one: Browser) =>
    (await one.get('/api/networks/checks')).body as InternetChecks
  expect(await checksOf(browser)).toEqual({
    ...{ certificate: false, without: ['Anna'], proxy: false, backup: false },
  })
  // Through the gateway, which says for whom.
  browser.address = '10.0.0.2'
  browser.headers = { 'x-forwarded-for': '10.0.0.20' }
  expect((await checksOf(browser)).proxy).toBe(true)
  // The gateway only names itself: then everybody would look like it.
  browser.headers = { 'x-forwarded-for': '10.0.0.2' }
  expect((await checksOf(browser)).proxy).toBe(false)

  browser.headers = { 'x-forwarded-for': '10.0.0.20' }
  const open = (typed: string) =>
    browser.confirmed(
      { action: 'internet.open', object: '', typed },
      'PATCH',
      '/api/networks/zones/internet',
      { open: true },
    )
  expect((await open('Internet')).body).toEqual({ code: 'invalid', detail: 'typed' })
  const direct = await browser.patch('/api/networks/zones/internet', { open: true })
  expect(direct.body).toEqual({ code: 'forbidden', detail: 'unconfirmed' })
  const opened = await open(server.core.origin.hostname)
  expect(opened.body).toEqual({ code: 'conflict', detail: 'checks' })
  expect((await viewOf(browser)).networks.internet.open).toBe(false)
  // The rest can be chosen before, except for the one cell that never changes.
  const rest = { dangerous: true, ownerSignIn: 'never' }
  expect((await browser.patch('/api/networks/zones/internet', rest)).status).toBe(200)
  const weaker = await browser.patch('/api/networks/zones/internet', { secondFactor: 'role' })
  expect(weaker.body).toEqual({ code: 'invalid', detail: 'secondFactor' })
})

it('from the internet nobody gets in with a password alone, even if it is open', async () => {
  await addPerson(server, 'Anna')
  const now = getSetting(server.core, networkSettings)
  setSetting(server.core, networkSettings, { ...now, internet: { ...now.internet, open: true } })
  const browser = server.browser('203.0.113.9')
  browser.proxy = '10.0.0.2'
  const answer = await signIn(browser)
  expect(answer.body).toEqual({ code: 'forbidden', detail: 'second_factor' })
})

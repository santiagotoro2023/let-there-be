import { defaultNetworks, type Networks } from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { networkSettings, setSetting } from '../core/settings.ts'
import { sessions, users } from '../db/schema.ts'
import {
  addPerson,
  setUpOwner,
  signIn,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

let server: TestServer
beforeEach(async () => {
  server = await startTestServer({ trustedProxies: [nginx] })
})
afterEach(async () => {
  await server.close()
})

const openInternet = (change: Partial<Networks['internet']> = {}) => {
  const internet = { ...defaultNetworks.internet, open: true, ...change }
  setSetting(server.core, networkSettings, { ...defaultNetworks, internet })
}
const outside = '203.0.113.9'
const nginx = '10.0.0.2'

describe('SECURITY 5: sessions', () => {
  it('are a cookie that only our page sends, and only its hash is kept', async () => {
    await addPerson(server)
    const browser = server.browser()
    const { headers } = await signIn(browser)
    expect(headers['set-cookie']).toMatch(
      /^__Host-let-there-be=[\w-]{43}; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Strict; Secure$/,
    )
    const token = browser.cookies.get('__Host-let-there-be') ?? ''
    const kept = server.core.db.select().from(sessions).all()
    expect(kept).toHaveLength(1)
    expect(JSON.stringify(kept)).not.toContain(token)
    expect(server.logged()).not.toContain(token)
  })

  it('end after 7 days without use, and after 30 in any case', async () => {
    await addPerson(server)
    const browser = server.browser()
    await signIn(browser)
    const state = async () => ((await browser.get('/api/session')).body as { state: string }).state
    for (let day = 0; day < 28; day += 6) {
      server.wait({ days: 6 })
      if (day < 24) expect(await state()).toBe('signed_in')
    }
    server.wait({ hours: 1 })
    expect(await state()).toBe('signed_out')
    await signIn(browser)
    server.wait({ days: 7, minutes: 1 })
    expect(await state()).toBe('signed_out')
  })

  it('end everywhere else when the password changes, and get a new token', async () => {
    await addPerson(server)
    const [here, there] = [server.browser(), server.browser()]
    await signIn(here)
    await signIn(there)
    const before = here.cookies.get('__Host-let-there-be')
    const next = { password: 'another-lamp-in-the-cellar' }
    expect((await here.post('/api/me/password', next)).status).toBe(200)
    expect(here.cookies.get('__Host-let-there-be')).not.toBe(before)
    expect((await here.get('/api/me/sessions')).status).toBe(200)
    expect((await there.get('/api/me/sessions')).status).toBe(401)
    expect((await signIn(there)).status).toBe(401)
  })

  it('can be seen and ended by their person, not by others', async () => {
    const { browser: marco } = await setUpOwner(server)
    await addPerson(server)
    const [here, there] = [server.browser(), server.browser('10.0.0.31')]
    await signIn(here)
    await signIn(there)
    const { body } = await here.get('/api/me/sessions')
    const list = (body as { sessions: { id: string; address: string; current: boolean }[] })
      .sessions
    expect(list.map(({ address, current }) => [address, current])).toEqual([
      ['10.0.0.20', true],
      ['10.0.0.31', false],
    ])
    const other = list[1]?.id ?? ''
    expect((await marco.delete(`/api/me/sessions/${other}`)).status).toBe(404)
    expect((await here.delete(`/api/me/sessions/${other}`)).status).toBe(200)
    expect((await there.get('/api/me/sessions')).status).toBe(401)
  })

  it('end at once when somebody is blocked', async () => {
    const id = await addPerson(server)
    const browser = server.browser()
    await signIn(browser)
    server.core.db.update(users).set({ state: 'blocked' }).where(eq(users.id, id)).run()
    expect((await browser.get('/api/me/sessions')).status).toBe(401)
  })

  it('need a new sign-in after ten minutes for what is dangerous', async () => {
    const { browser, phone } = await setUpOwner(server)
    server.wait({ minutes: 11 })
    const refused = await browser.post('/api/me/recovery-codes')
    expect(refused.body).toEqual({ code: 'forbidden', detail: 'sign_in_again' })
    expect((await browser.post('/api/session/proof', { password: 'wrong' })).status).toBe(401)
    expect((await browser.post('/api/session/proof', { code: phone.code() })).status).toBe(200)
    expect((await browser.post('/api/me/recovery-codes')).status).toBe(200)
  })
})

describe('SECURITY 2: from the internet', () => {
  /** Leaves the house with it. From there everything comes through NGINX. */
  const goOut = (browser: Browser) => {
    browser.address = outside
    browser.proxy = nginx
    return browser
  }

  it('the port of the app itself never answers, only NGINX does', async () => {
    openInternet()
    const browser = server.browser(outside)
    const refused = { code: 'forbidden', detail: 'network' }
    expect((await browser.get('/api/session')).body).toEqual(refused)
    // Saying that one is a proxy does not make one.
    browser.headers = { 'x-forwarded-for': '10.0.0.20' }
    expect((await browser.get('/api/session')).body).toEqual(refused)
    expect((await goOut(server.browser()).get('/api/session')).status).toBe(200)
  })

  it('there is no answer unless it was switched on', async () => {
    const { browser } = await setUpOwner(server)
    goOut(browser)
    for (const url of ['/', '/api/session', '/api/me/sessions']) {
      const { status, body } = await browser.get(url)
      expect([status, body]).toEqual([403, { code: 'forbidden', detail: 'network' }])
    }
  })

  it('nobody gets in without a second factor', async () => {
    await addPerson(server)
    openInternet()
    const browser = goOut(server.browser())
    expect((await signIn(browser)).body).toEqual({ code: 'forbidden', detail: 'second_factor' })
    expect((await signIn(browser, 'anna', 'wrong')).body).toEqual({ code: 'wrong' })
  })

  it('a session from home without a second factor waits until its person is back', async () => {
    await addPerson(server)
    openInternet()
    const browser = server.browser()
    await signIn(browser)
    goOut(browser)
    expect((await browser.get('/api/me/sessions')).status).toBe(401)
    browser.address = '10.0.0.20'
    browser.proxy = undefined
    expect((await browser.get('/api/me/sessions')).status).toBe(200)
  })

  it('the owner gets in only with a passkey', async () => {
    const { browser, phone } = await setUpOwner(server)
    openInternet()
    const away = goOut(server.browser())
    await signIn(away, 'marco')
    const code = await away.post('/api/session/code', { code: phone.code() })
    expect(code.body).toEqual({ code: 'forbidden', detail: 'passkey' })
    goOut(browser)
    expect((await browser.get('/api/me/sessions')).status).toBe(401)

    openInternet({ ownerSignIn: 'any' })
    expect((await browser.get('/api/me/sessions')).status).toBe(200)
  })

  it('administration is off until it is switched on', async () => {
    const { browser } = await setUpOwner(server)
    openInternet({ ownerSignIn: 'any' })
    goOut(browser)
    const refused = { code: 'forbidden', detail: 'network' }
    for (const url of ['/api/people', '/api/networks', '/api/backups']) {
      expect((await browser.get(url)).body).toEqual(refused)
    }
    openInternet({ ownerSignIn: 'any', administration: true })
    expect((await browser.get('/api/people')).status).toBe(200)
  })

  it('nothing of level 3 is done until it is switched on, also not with a token from home', async () => {
    const { browser } = await setUpOwner(server)
    const anna = await addPerson(server)
    const refused = { code: 'forbidden', detail: 'network' }
    const deed = { action: 'person.remove', object: anna, typed: 'Anna' }
    const ask = () => browser.post('/api/confirmations', deed)
    const remove = async (token: unknown) => {
      browser.headers = { 'x-confirmation': String(token) }
      return browser.delete(`/api/people/${anna}`)
    }
    const { token } = (await ask()).body as { token: string }
    openInternet({ ownerSignIn: 'any', administration: true })
    goOut(browser)
    expect((await ask()).body).toEqual(refused)
    expect((await remove(token)).body).toEqual(refused)
    expect(server.core.db.select().from(users).all()).toHaveLength(2)

    openInternet({ ownerSignIn: 'any', administration: true, dangerous: true })
    const again = (await ask()).body as { token: string }
    expect((await remove(again.token)).status).toBe(200)
  })

  it('a session ends after 12 hours without use', async () => {
    const { browser } = await setUpOwner(server)
    openInternet({ ownerSignIn: 'any' })
    goOut(browser)
    server.wait({ hours: 11 })
    expect((await browser.get('/api/me/sessions')).status).toBe(200)
    server.wait({ hours: 13 })
    expect((await browser.get('/api/me/sessions')).status).toBe(401)
  })
})

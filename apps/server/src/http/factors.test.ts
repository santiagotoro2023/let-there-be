import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { totpSecrets, users } from '../db/schema.ts'
import { Authenticator } from '../testing/authenticator.ts'
import {
  addPerson,
  goodPassword,
  origin,
  setUpOwner,
  signIn,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

let server: TestServer
beforeEach(async () => {
  server = await startTestServer()
})
afterEach(async () => {
  await server.close()
})

describe('SECURITY 3: the setup code', () => {
  const owner = { name: 'Marco', password: goodPassword, language: 'de' }

  it('is needed to become the owner', async () => {
    const browser = server.browser()
    expect((await browser.get('/api/session')).body).toMatchObject({ state: 'setup' })
    expect((await browser.post('/api/setup/owner', owner)).status).toBe(403)
    expect((await browser.post('/api/setup/code', { code: 'WRONG234' })).body).toEqual({
      code: 'wrong',
    })
    // Small letters and a gap in the middle are fine.
    const code = server
      .setupCode()
      .toLowerCase()
      .replace(/^(.{4})/, '$1 ')
    expect((await browser.post('/api/setup/code', { code })).status).toBe(200)
    expect((await browser.get('/api/setup')).body).toEqual({ codeEntered: true })
    const made = await browser.post('/api/setup/owner', owner)
    expect(made.body).toMatchObject({
      state: 'factor',
      me: { displayName: 'Marco', role: { base: 'owner' }, language: 'de', factorDemanded: true },
    })
  })

  it('is worth nothing once somebody exists', async () => {
    const late = server.browser()
    await late.post('/api/setup/code', { code: server.setupCode() })
    await setUpOwner(server)
    expect((await late.post('/api/setup/owner', { ...owner, name: 'Eve' })).status).toBe(409)
    const later = server.browser()
    expect((await later.post('/api/setup/code', { code: server.setupCode() })).status).toBe(409)
    expect((await later.get('/api/setup')).status).toBe(404)
  })

  it('cannot be guessed', async () => {
    const browser = server.browser()
    const guess = () => browser.post('/api/setup/code', { code: 'AAAAAAAA' })
    for (let time = 0; time < 5; time++) expect((await guess()).status).toBe(401)
    expect((await guess()).body).toMatchObject({ code: 'too_many', retryAfterMs: 60_000 })
  })

  it('does not allow a password that is easy to guess', async () => {
    const browser = server.browser()
    await browser.post('/api/setup/code', { code: server.setupCode() })
    for (const password of ['short', '1qaz2wsx3edc', 'marco-is-the-best']) {
      const { status, body } = await browser.post('/api/setup/owner', { ...owner, password })
      expect([status, body]).toEqual([400, { code: 'invalid', detail: 'password' }])
    }
  })
})

describe('SECURITY 3: the second factor', () => {
  it('has to be set up by the owner before anything else', async () => {
    const browser = server.browser()
    await browser.post('/api/setup/code', { code: server.setupCode() })
    await browser.post('/api/setup/owner', {
      name: 'Marco',
      password: goodPassword,
      language: 'en',
    })
    const early = await browser.get('/api/me/sessions')
    expect([early.status, early.body]).toEqual([
      403,
      { code: 'forbidden', detail: 'second_factor' },
    ])
    expect((await browser.post('/api/me/enrolled')).status).toBe(409)
  })

  it('is asked for after the password, and each code works once', async () => {
    const { phone } = await setUpOwner(server)
    const browser = server.browser()
    expect((await signIn(browser, 'marco')).body).toMatchObject({ state: 'code' })
    expect((await browser.get('/api/me/sessions')).status).toBe(401)
    const code = phone.code()
    expect((await browser.post('/api/session/code', { code })).body).toMatchObject({
      state: 'signed_in',
    })
    const second = server.browser()
    await signIn(second, 'marco')
    expect((await second.post('/api/session/code', { code })).body).toEqual({ code: 'wrong' })
  })

  it('allows a clock that is half a minute off, not more', async () => {
    const { phone } = await setUpOwner(server)
    const browser = server.browser()
    await signIn(browser, 'marco')
    expect((await browser.post('/api/session/code', { code: phone.code(-90) })).status).toBe(401)
    expect((await browser.post('/api/session/code', { code: phone.code(-30) })).status).toBe(200)
  })

  it('can be one of ten codes on paper, each once', async () => {
    const { recoveryCodes } = await setUpOwner(server)
    expect(new Set(recoveryCodes).size).toBe(10)
    const [code = ''] = recoveryCodes
    const browser = server.browser()
    await signIn(browser, 'marco')
    const entered = await browser.post('/api/session/code', { code: code.toUpperCase() })
    expect(entered.body).toMatchObject({ me: { factors: { recoveryCodes: 9 } } })
    const second = server.browser()
    await signIn(second, 'marco')
    expect((await second.post('/api/session/code', { code })).status).toBe(401)
  })

  it('waits ten minutes for the code', async () => {
    const { phone } = await setUpOwner(server)
    const browser = server.browser()
    await signIn(browser, 'marco')
    server.wait({ minutes: 11 })
    expect((await browser.post('/api/session/code', { code: phone.code() })).status).toBe(401)
  })

  it('is encrypted or hashed in the database', async () => {
    const { recoveryCodes } = await setUpOwner(server)
    const { db } = server.core
    const secret = db.select().from(totpSecrets).get()?.secret
    expect(secret?.length).toBe(12 + 16 + 32)
    const everything = JSON.stringify(
      ['recovery_codes', 'users', 'sessions', 'attempts'].map((table) =>
        db.$client.prepare(`select * from ${table}`).all(),
      ),
    )
    for (const code of recoveryCodes) expect(everything).not.toContain(code.replace('-', ''))
    expect(everything).not.toContain(goodPassword)
  })

  it('cannot be removed by somebody who has to have one', async () => {
    const { browser } = await setUpOwner(server)
    expect((await browser.delete('/api/me/app')).body).toMatchObject({ detail: 'last_factor' })
  })

  it('is demanded at once from somebody who becomes an admin', async () => {
    await setUpOwner(server)
    const id = await addPerson(server)
    const anna = server.browser()
    expect((await signIn(anna)).body).toMatchObject({ state: 'signed_in' })
    server.core.db.update(users).set({ roleId: 'admin' }).where(eq(users.id, id)).run()
    expect((await anna.get('/api/session')).body).toMatchObject({ state: 'factor' })
    expect((await anna.get('/api/me/sessions')).status).toBe(403)
  })
})

describe('SECURITY 3: passkeys', () => {
  const addKey = async (browser: Browser, key: Authenticator, name = 'Laptop') => {
    const { body } = await browser.post('/api/me/passkeys/question')
    const { id, options } = body as {
      id: string
      options: Parameters<Authenticator['register']>[0]
    }
    return browser.post('/api/me/passkeys', { id, name, response: key.register(options) })
  }
  const useKey = async (browser: Browser, key: Authenticator) => {
    const { body } = await browser.post('/api/session/passkey/question')
    const { id, options } = body as { id: string; options: { challenge: string } }
    const answer = { id, response: key.answer(options) }
    return { answer, result: await browser.post('/api/session/passkey', answer) }
  }

  it('replace password and code together', async () => {
    const { browser } = await setUpOwner(server)
    const key = new Authenticator(origin)
    expect((await addKey(browser, key)).status).toBe(200)
    const other = server.browser()
    const { result, answer } = await useKey(other, key)
    expect(result.body).toMatchObject({ state: 'signed_in', me: { name: 'marco' } })
    // The same answer a second time is worth nothing.
    expect((await server.browser().post('/api/session/passkey', answer)).status).toBe(401)
  })

  it('can be several, each with a name, and one can go without the others', async () => {
    const { browser } = await setUpOwner(server)
    const [laptop, phone] = [new Authenticator(origin), new Authenticator(origin)]
    await addKey(browser, laptop)
    await addKey(browser, phone, 'Phone')
    const keys = async () => {
      const { body } = await browser.get('/api/me/factors')
      return (body as { passkeys: { id: string; name: string }[] }).passkeys
    }
    expect((await keys()).map(({ name }) => name).sort()).toEqual(['Laptop', 'Phone'])
    const lost = (await keys()).find(({ name }) => name === 'Phone')
    expect((await browser.delete(`/api/me/passkeys/${lost?.id ?? ''}`)).status).toBe(200)
    expect((await useKey(server.browser(), phone)).result.body).toEqual({ code: 'wrong' })
    expect((await useKey(server.browser(), laptop)).result.status).toBe(200)
  })

  it.each([
    ['of another page', new Authenticator('https://home.example.org')],
    ['without finger, face or PIN', new Authenticator(origin, { verifies: false })],
  ])('%s are refused', async (_what, key) => {
    const { browser } = await setUpOwner(server)
    expect((await addKey(browser, key)).body).toEqual({ code: 'wrong' })
  })

  it('that nobody knows are refused', async () => {
    await setUpOwner(server)
    const key = new Authenticator(origin)
    expect((await useKey(server.browser(), key)).result.body).toEqual({ code: 'wrong' })
  })

  it('are only offered on the name, not by address', async () => {
    const { browser } = await setUpOwner(server)
    browser.headers = { host: '10.0.0.5:8443', origin: 'https://10.0.0.5:8443' }
    expect((await browser.get('/api/session')).body).toMatchObject({ passkeys: false })
    expect((await browser.post('/api/session/passkey/question')).status).toBe(409)
  })
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { users } from '../db/schema.ts'
import {
  addPerson,
  setUpOwner,
  signIn,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

let server: TestServer
let owner: Browser
let anna: string

beforeEach(async () => {
  server = await startTestServer()
  owner = (await setUpOwner(server)).browser
  anna = await addPerson(server)
})
afterEach(() => server.close())

const ask = (browser: Browser, deed: object) => browser.post('/api/confirmations', deed)
const remove = (browser: Browser, id: string, token: string) => {
  browser.headers = { 'x-confirmation': token }
  return browser.delete(`/api/people/${id}`)
}
const tokenFor = async (browser: Browser, object: string, typed: string) =>
  ((await ask(browser, { action: 'person.remove', object, typed })).body as { token: string }).token
const names = () =>
  server.core.db
    .select()
    .from(users)
    .all()
    .map(({ displayName }) => displayName)

const refused = { code: 'forbidden', detail: 'unconfirmed' }

describe('SECURITY 7: a confirmation', () => {
  it('needs the name for what cannot be taken back', async () => {
    const deed = { action: 'person.remove', object: anna }
    for (const typed of [undefined, '', 'anna', 'Marco']) {
      expect((await ask(owner, { ...deed, typed })).body).toEqual({
        code: 'invalid',
        detail: 'typed',
      })
    }
    expect((await remove(owner, anna, await tokenFor(owner, anna, ' Anna '))).status).toBe(200)
    expect(names()).toEqual(['Marco'])
  })

  it('counts once', async () => {
    const luca = await addPerson(server, 'Luca')
    const token = await tokenFor(owner, anna, 'Anna')
    // For somebody else it does not count, and is used up.
    expect((await remove(owner, luca, token)).body).toEqual(refused)
    expect((await remove(owner, anna, token)).body).toEqual(refused)
    expect(names()).toHaveLength(3)
  })

  it('counts for two minutes', async () => {
    const token = await tokenFor(owner, anna, 'Anna')
    server.wait({ seconds: 121 })
    expect((await remove(owner, anna, token)).body).toEqual(refused)
  })

  it('counts only for the action it was given for', async () => {
    const { body } = await ask(owner, { action: 'person.reset_factors', object: anna })
    expect((await remove(owner, anna, (body as { token: string }).token)).body).toEqual(refused)
  })

  it('counts only where it was given, not on another device or for somebody else', async () => {
    await addPerson(server, 'Luca', 'admin')
    const other = await setUpAgain('Luca')
    const token = await tokenFor(owner, anna, 'Anna')
    expect((await remove(other, anna, token)).body).toEqual(refused)
    expect(names()).toContain('Anna')
  })

  it('is not given to whoever may not do it, and does not tell them names', async () => {
    const browser = server.browser()
    await signIn(browser)
    for (const typed of ['Marco', 'Nobody']) {
      const deed = { action: 'person.remove', object: anna, typed }
      expect((await ask(browser, deed)).body).toEqual({ code: 'forbidden' })
    }
  })

  it('asks for a new sign-in first if the last one is long ago', async () => {
    server.wait({ minutes: 11 })
    const { body } = await ask(owner, { action: 'person.remove', object: anna, typed: 'Anna' })
    expect(body).toEqual({ code: 'forbidden', detail: 'sign_in_again' })
  })
})

/** Signs in somebody who has only a password, from a network where that is enough. */
async function setUpAgain(name: string): Promise<Browser> {
  const browser = server.browser()
  await signIn(browser, name)
  // An admin has to set up a second factor first.
  const { body } = await browser.post('/api/me/app')
  const { Phone } = await import('../testing/server.ts')
  const phone = new Phone(server.core, (body as { key: string }).key)
  await browser.post('/api/me/app/code', { code: phone.code() })
  await browser.post('/api/me/recovery-codes')
  await browser.post('/api/me/enrolled')
  return browser
}

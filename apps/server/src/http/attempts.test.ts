import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { users } from '../db/schema.ts'
import { addPerson, signIn, startTestServer, type TestServer } from '../testing/server.ts'

let server: TestServer
beforeEach(async () => {
  server = await startTestServer()
})
afterEach(async () => {
  await server.close()
})

describe('SECURITY 3: wrong attempts', () => {
  it('make an account wait 1, 2, 4, 8 and then always 15 minutes', async () => {
    await addPerson(server)
    const browser = server.browser()
    for (let time = 0; time < 5; time++) {
      browser.address = `10.0.1.${String(time)}`
      expect((await signIn(browser, 'anna', 'wrong')).body).toEqual({ code: 'wrong' })
    }
    for (const [index, minutes] of [1, 2, 4, 8, 15, 15].entries()) {
      browser.address = `10.0.2.${String(index)}`
      // Also the right password has to wait, otherwise a guess would show itself.
      const { status, body } = await signIn(browser)
      expect([status, body]).toEqual([429, { code: 'too_many', retryAfterMs: minutes * 60_000 }])
      server.wait({ minutes })
      expect((await signIn(browser, 'anna', 'wrong')).status).toBe(401)
    }
    server.wait({ minutes: 15 })
    expect((await signIn(browser)).status).toBe(200)
    expect((await signIn(server.browser(), 'anna', 'wrong')).status).toBe(401)
  })

  it('make an address wait after twenty in an hour, whatever the names', async () => {
    await addPerson(server)
    const browser = server.browser()
    for (let time = 0; time < 20; time++) {
      expect((await signIn(browser, `nobody-${String(time)}`)).status).toBe(401)
    }
    expect((await signIn(browser)).status).toBe(429)
    expect((await signIn(server.browser('10.0.0.99'))).status).toBe(200)
    server.wait({ hours: 1 })
    expect((await signIn(browser)).status).toBe(200)
  }, 20_000)

  it('count also when they come at the same moment', async () => {
    await addPerson(server)
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, time) =>
        signIn(server.browser(`10.0.3.${String(time)}`), 'anna', 'wrong'),
      ),
    )
    expect(answers.filter(({ status }) => status === 401)).toHaveLength(5)
  })

  it('look the same for a name that does not exist', async () => {
    const id = await addPerson(server)
    const timed = async (name: string) => {
      const start = performance.now()
      const { status, body } = await signIn(server.browser(), name, 'not the password')
      return { status, body: body, ms: performance.now() - start }
    }
    await timed('warm-up')
    const known = await timed('anna')
    const unknown = await timed('berta')
    expect(unknown.body).toEqual(known.body)
    // Both spend their time on the same calculation. Without it an answer takes 2 ms.
    expect(unknown.ms).toBeGreaterThan(known.ms / 3)
    server.core.db.update(users).set({ state: 'blocked' }).where(eq(users.id, id)).run()
    expect((await signIn(server.browser())).body).toEqual(known.body)
  })
})

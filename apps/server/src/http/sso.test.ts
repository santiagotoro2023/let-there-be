import { defaultNetworks } from '@let-there-be/shared'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { networkSettings, setSetting } from '../core/settings.ts'
import { identities, identityProviders, users } from '../db/schema.ts'
import { FakeProvider } from '../testing/provider.ts'
import {
  addPerson,
  setUpOwner,
  signIn,
  removePerson,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

let server: TestServer
let marco: Browser
let provider: FakeProvider

beforeEach(async () => {
  // The library reads the clock itself, and an ID token holds times.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-29T10:01:00.000Z') })
  server = await startTestServer({ trustedProxies: ['10.0.0.2'] })
  ;({ browser: marco } = await setUpOwner(server))
  provider = await new FakeProvider(server.core.now).start()
})
afterEach(async () => {
  provider.stop()
  await server.close()
  vi.useRealTimers()
})

async function add(change: object = {}) {
  const { status, body } = await marco.post('/api/identity-providers', {
    ...{ name: 'Our house', issuer: provider.issuer, clientId: provider.clientId },
    ...{ clientSecret: provider.secret, fingerprint: null, secondFactor: false },
    ...{ groupsClaim: null, roleByGroup: [], newPeopleRoleId: 'member' },
    ...change,
  })
  return { status, body, id: (body as { id?: string }).id ?? '' }
}
const setOut = async (browser: Browser, id: string, purpose = 'sign-in') => {
  const { body } = await browser.post(`/api/sso/${purpose}`, { provider: id })
  return provider.visit((body as { url: string }).url)
}
const travel = async (browser: Browser, id: string, purpose = 'sign-in') =>
  browser.post('/api/sso/back', { search: await setOut(browser, id, purpose) })
const roleOf = (name: string) =>
  server.core.db.select().from(users).where(eq(users.name, name)).get()?.roleId

describe('SECURITY 3: single sign-on', () => {
  it('lets somebody in, and knows them again under another name', async () => {
    const { id } = await add()
    const first = await travel(server.browser(), id)
    expect(first.body).toMatchObject({
      purpose: 'sign-in',
      session: { state: 'signed_in', me: { displayName: 'Berta', role: { id: 'member' } } },
    })
    provider.person = { sub: 'person-1', name: 'Berta Muster' }
    const again = await travel(server.browser(), id)
    expect(again.body).toMatchObject({ session: { me: { displayName: 'Berta' } } })
  })

  it('refuses people nobody has invited, unless they are welcome', async () => {
    const { id } = await add({ newPeopleRoleId: null })
    const refused = await travel(server.browser(), id)
    expect([refused.status, refused.body]).toEqual([
      403,
      { code: 'forbidden', detail: 'unknown_person' },
    ])
  })

  it('never takes the same name or e-mail address for the same person', async () => {
    await addPerson(server, 'Berta')
    const { id } = await add()
    provider.person = { sub: 'person-1', name: 'Berta', email: 'berta@example.com' }
    expect((await travel(server.browser(), id)).body).toEqual({ code: 'conflict', detail: 'name' })
  })

  it('links an account only while signed in to it', async () => {
    const { id } = await add({ newPeopleRoleId: null })
    await addPerson(server)
    const anna = server.browser()
    await signIn(anna)
    expect((await travel(anna, id, 'link')).body).toMatchObject({ purpose: 'link' })
    expect((await anna.get('/api/me/links')).body).toMatchObject({ links: [{ name: 'Our house' }] })
    const other = server.browser()
    expect((await travel(other, id)).body).toMatchObject({ session: { me: { name: 'anna' } } })
    // It belongs to one person only.
    expect((await travel(marco, id, 'link')).status).toBe(409)
    expect((await anna.delete(`/api/me/links/${id}`)).status).toBe(200)
    expect((await travel(server.browser(), id)).status).toBe(403)
  })

  it('follows the groups there, also when somebody leaves one', async () => {
    const roleByGroup = [
      { group: 'admins', roleId: 'admin' },
      { group: 'family', roleId: 'member' },
    ]
    const { id } = await add({ groupsClaim: 'realm.groups', roleByGroup, newPeopleRoleId: 'guest' })
    const enter = async (...groups: string[]) => {
      provider.person = { sub: 'person-1', name: 'Berta', realm: { groups } }
      await travel(server.browser(), id)
      return roleOf('berta')
    }
    expect(await enter('family', 'admins')).toBe('admin')
    expect(await enter('family')).toBe('member')
    provider.onlyOnRequest = ['realm']
    expect(await enter('admins')).toBe('admin')
    expect(await enter()).toBe('guest')
  })

  it('never makes or unmakes an owner', async () => {
    const roleByGroup = [{ group: 'admins', roleId: 'admin' }]
    expect((await add({ roleByGroup: [{ group: 'a', roleId: 'owner' }] })).status).toBe(400)
    expect((await add({ newPeopleRoleId: 'owner' })).status).toBe(400)
    const { id } = await add({ groupsClaim: 'groups', roleByGroup })
    provider.person = { sub: 'person-1', name: 'Marco', groups: ['admins'] }
    await travel(marco, id, 'link')
    await travel(server.browser(), id)
    expect(roleOf('marco')).toBe('owner')
  })
})

describe('SECURITY 3: what a provider cannot do', () => {
  it('keep a link to an account that got a new way in', async () => {
    const { id } = await add({ newPeopleRoleId: null })
    const annaId = await addPerson(server)
    const thief = server.browser()
    await signIn(thief)
    await travel(thief, id, 'link')
    const { body } = await marco.post(`/api/people/${annaId}/way-back`)
    const token = (body as { link: string }).link.split('#')[1]
    const password = 'another-lamp-in-the-cellar'
    const anna = await server
      .browser()
      .post('/api/invitation/accept', { token, name: 'Anna', password, language: 'en' })
    expect(anna.status).toBe(200)
    expect((await travel(server.browser(), id)).body).toMatchObject({ detail: 'unknown_person' })
  })

  it('be the only way in for an owner', async () => {
    const { id } = await add()
    const berta = server.browser()
    await travel(berta, id)
    const person = server.core.db.select().from(users).where(eq(users.name, 'berta')).get()
    const appoint = () => marco.patch(`/api/people/${person?.id ?? ''}`, { roleId: 'owner' })
    expect((await appoint()).body).toEqual({ code: 'conflict', detail: 'no_password' })
    expect(
      (await berta.post('/api/me/password', { password: 'a-lamp-in-the-cellar' })).status,
    ).toBe(200)
    expect((await appoint()).status).toBe(200)
  })
})

describe('SECURITY 3: the second factor with single sign-on', () => {
  it('is still asked for here, if the provider does not', async () => {
    const { id } = await add()
    await travel(marco, id, 'link')
    const other = server.browser()
    expect((await travel(other, id)).body).toMatchObject({ session: { state: 'code' } })
    expect((await other.get('/api/people')).status).toBe(401)
    // Somebody whose role demands one and who has none sets it up first.
    await marco.patch('/api/roles/member', { factorDemanded: true })
    provider.person = { sub: 'person-2', name: 'Carla' }
    expect((await travel(server.browser(), id)).body).toMatchObject({
      session: { state: 'factor' },
    })
  })

  it('is not asked for twice, if the provider does', async () => {
    const { id } = await add({ secondFactor: true })
    await travel(marco, id, 'link')
    expect((await travel(server.browser(), id)).body).toMatchObject({
      session: { state: 'signed_in' },
    })
  })

  it('is needed from the internet', async () => {
    const { id } = await add()
    const internet = { ...defaultNetworks.internet, open: true }
    setSetting(server.core, networkSettings, { ...defaultNetworks, internet })
    const away = server.browser('203.0.113.9')
    away.proxy = '10.0.0.2'
    expect((await travel(away, id)).body).toEqual({ code: 'forbidden', detail: 'second_factor' })
    await marco.patch(`/api/identity-providers/${id}`, { secondFactor: true })
    expect((await travel(away, id)).body).toMatchObject({ session: { state: 'signed_in' } })
  })
})

describe('SECURITY 3: the trip to the provider', () => {
  it('ends in the browser that began it, once, within ten minutes', async () => {
    const { id } = await add()
    const [mine, other] = [server.browser(), server.browser()]
    const { body } = await mine.post('/api/sso/sign-in', { provider: id })
    const { url } = body as { url: string }
    const search = provider.visit(url)
    // Somebody sends their own finished sign-in to another person.
    expect((await other.post('/api/sso/back', { search })).body).toEqual({ code: 'wrong' })
    const cookie = mine.cookies.get('__Host-let-there-be-trip') ?? ''
    expect((await mine.post('/api/sso/back', { search })).status).toBe(200)
    mine.cookies.set('__Host-let-there-be-trip', cookie)
    // Also with a new code from the provider, which it would accept.
    const again = await mine.post('/api/sso/back', { search: provider.visit(url) })
    expect(again.status).toBe(401)

    const late = await setOut(mine, id)
    server.wait({ minutes: 11 })
    expect((await mine.post('/api/sso/back', { search: late })).status).toBe(401)
  })

  it('ends for the person who began it, not for whoever sits there now', async () => {
    const { id } = await add()
    await addPerson(server)
    const anna = server.browser()
    await signIn(anna)
    const search = await setOut(anna, id, 'link')
    marco.cookies.set(
      '__Host-let-there-be-trip',
      anna.cookies.get('__Host-let-there-be-trip') ?? '',
    )
    expect((await marco.post('/api/sso/back', { search })).body).toEqual({ code: 'wrong' })
    expect(server.core.db.select().from(identities).all()).toEqual([])
  })

  /** It may begin with any letter, also with the one put in its place. */
  const another = (found: string) => found.slice(0, -1) + (found.endsWith('_') ? '-' : '_')
  it.each([
    ['a changed state', (search: string) => search.replace(/state=./, another)],
    ['another code', (search: string) => search.replace(/code=./, another)],
    ['a refusal', () => '?error=access_denied'],
    ['nothing', () => ''],
  ])('does not end well with %s', async (_what, change) => {
    const { id } = await add()
    const browser = server.browser()
    const search = change(await setOut(browser, id))
    expect((await browser.post('/api/sso/back', { search })).body).toEqual({ code: 'wrong' })
  })

  it.each([
    ['another signature', { signature: true }],
    ['another sender', { claims: { iss: 'https://evil.example' } }],
    ['another receiver', { claims: { aud: 'another-app' } }],
    ['another nonce', { claims: { nonce: 'other' } }],
    ['a time that is over', { claims: { exp: 1 } }],
  ])('does not end well with %s', async (_what, tamper) => {
    const { id } = await add()
    provider.tamper = tamper
    expect((await travel(server.browser(), id)).body).toEqual({ code: 'wrong' })
    expect(server.core.db.select().from(identities).all()).toEqual([])
  })

  it('proves again who somebody is, but only with a new sign-in there', async () => {
    const { id } = await add()
    await travel(marco, id, 'link')
    server.wait({ minutes: 11 })
    vi.setSystemTime(server.core.now())
    const dangerous = () => marco.post('/api/me/recovery-codes')
    expect((await dangerous()).body).toMatchObject({ detail: 'sign_in_again' })
    const longAgo = Math.floor(server.core.now().getTime() / 1000) - 3600
    provider.tamper = { claims: { auth_time: longAgo } }
    expect((await travel(marco, id, 'proof')).body).toEqual({ code: 'wrong' })
    provider.tamper = {}
    expect((await travel(marco, id, 'proof')).status).toBe(200)
    expect((await dangerous()).status).toBe(200)
  })
})

describe('sign-in providers', () => {
  it('are tested before they are saved, and their secret never comes back', async () => {
    expect((await add({ issuer: `${provider.issuer}/nothing` })).body).toEqual({
      code: 'unreachable',
      detail: 'issuer',
    })
    await add()
    const { body } = await marco.get('/api/identity-providers')
    expect(body).toMatchObject({ providers: [{ hasSecret: true }] })
    expect(JSON.stringify(body)).not.toContain(provider.secret)
    const kept = server.core.db.select().from(identityProviders).get()
    expect(kept?.clientSecret?.toString('latin1')).not.toContain(provider.secret)
    expect(server.logged()).not.toContain(provider.secret)
    const names = await server.browser().get('/api/sso')
    expect(names.body).toEqual({ providers: [{ id: kept?.id, name: 'Our house' }] })
  })

  it('say it when the secret is wrong', async () => {
    const { id } = await add({ clientSecret: 'wrong' })
    expect((await travel(server.browser(), id)).body).toEqual({ code: 'credential_rejected' })
  })

  it('cannot be moved to another address, because people are linked to them', async () => {
    const { id } = await add()
    const { status } = await marco.patch(`/api/identity-providers/${id}`, {
      issuer: 'https://evil.example',
    })
    expect(status).toBe(400)
  })

  it('are not removed while somebody has no other way in', async () => {
    const { id } = await add()
    await travel(server.browser(), id)
    const deed = { action: 'provider.remove', object: id }
    const remove = () => marco.confirmed(deed, 'DELETE', `/api/identity-providers/${id}`)
    expect((await remove()).body).toEqual({
      code: 'conflict',
      detail: 'only_way_in',
    })
    const berta = server.core.db.select().from(users).where(eq(users.name, 'berta')).get()
    await removePerson(marco, berta?.id ?? '', 'Berta')
    expect((await remove()).status).toBe(200)
  })
})

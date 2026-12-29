import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { grants, users } from '../db/schema.ts'
import {
  addPerson,
  goodPassword,
  Phone,
  setUpOwner,
  signIn,
  removePerson,
  startTestServer,
  type Browser,
  type TestServer,
} from '../testing/server.ts'

let server: TestServer
let marco: Browser
beforeEach(async () => {
  server = await startTestServer()
  ;({ browser: marco } = await setUpOwner(server))
})
afterEach(async () => {
  await server.close()
})

/** An admin without the detour over a second factor: the demand is tested elsewhere. */
async function admin(name = 'Ada') {
  const id = await addPerson(server, name, 'admin')
  const browser = server.browser()
  await signIn(browser, name)
  const { body } = await browser.post('/api/me/app')
  const phone = new Phone(server.core, (body as { key: string }).key)
  await browser.post('/api/me/app/code', { code: phone.code() })
  await browser.post('/api/me/recovery-codes')
  await browser.post('/api/me/enrolled')
  return { id, browser }
}
const invite = async (browser: Browser, roleId = 'member', groupIds: string[] = []) => {
  const answer = await browser.post('/api/invitations', { displayName: 'Anna', roleId, groupIds })
  const { link } = answer.body as { link?: string }
  return { ...answer, token: link?.split('#')[1] ?? '' }
}
const accept = (token: string, change: object = {}, browser = server.browser()) =>
  browser.post('/api/invitation/accept', {
    ...{ token, name: 'Anna', password: goodPassword, language: 'de' },
    ...change,
  })
const add = async (browser: Browser, url: string, body: object) => {
  const answer = await browser.post(url, body)
  return { ...answer, id: (answer.body as { id?: string }).id ?? '' }
}

describe('SECURITY 3: an invitation', () => {
  it('works once, with the role and groups it was made for', async () => {
    const { id } = await add(marco, '/api/groups', { name: 'Family' })
    const { token } = await invite(marco, 'member', [id])
    expect((await server.browser().post('/api/invitation', { token })).body).toEqual({
      displayName: 'Anna',
      back: false,
    })
    expect((await accept(token)).body).toMatchObject({
      state: 'signed_in',
      me: { displayName: 'Anna', role: { id: 'member' }, language: 'de' },
    })
    const { body } = await marco.get('/api/people')
    expect(body).toMatchObject({ people: [{}, { name: 'anna', groupIds: [id] }], invitations: [] })
    expect((await accept(token, { name: 'Eve' })).status).toBe(404)
  })

  it('works once also in two windows at the same moment', async () => {
    const { token } = await invite(marco)
    const answers = await Promise.all([accept(token), accept(token, { name: 'Berta' })])
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 404])
  })

  it('ends after 72 hours or when it is withdrawn', async () => {
    const first = await invite(marco)
    server.wait({ hours: 72, seconds: 1 })
    expect((await accept(first.token)).status).toBe(404)
    const second = await invite(marco)
    const { body } = await marco.get('/api/people')
    const [open] = (body as { invitations: { id: string }[] }).invitations
    expect((await marco.delete(`/api/invitations/${open?.id ?? ''}`)).status).toBe(200)
    expect((await accept(second.token)).status).toBe(404)
  })

  it('stands neither in the database nor in the log', async () => {
    const { token } = await invite(marco)
    await accept(token)
    const kept = server.core.db.$client.prepare('select * from invitations').all()
    expect(JSON.stringify(kept)).not.toContain(token)
    expect(server.logged()).not.toContain(token)
  })

  it('does not take a name that somebody has, and stays good', async () => {
    const { token } = await invite(marco)
    expect((await accept(token, { name: 'MARCO' })).body).toEqual({
      code: 'conflict',
      detail: 'name',
    })
    expect((await accept(token)).status).toBe(200)
  })

  it('back in replaces password and second factor and signs out everywhere', async () => {
    const id = await addPerson(server)
    const lost = server.browser()
    await signIn(lost)
    const { body } = await marco.post(`/api/people/${id}/way-back`)
    const token = (body as { link: string }).link.split('#')[1] ?? ''
    expect((await lost.get('/api/me/sessions')).status).toBe(200)
    const password = 'another-lamp-in-the-cellar'
    expect((await accept(token, { password })).body).toMatchObject({ me: { id } })
    expect((await lost.get('/api/me/sessions')).status).toBe(401)
    expect((await signIn(lost)).status).toBe(401)
  })
})

describe('SECURITY 4: owners', () => {
  const change = (browser: Browser, id: string, body: object) =>
    browser.patch(`/api/people/${id}`, body)

  it('are appointed and touched only by owners', async () => {
    const { browser, id } = await admin()
    const anna = await addPerson(server)
    const [owner] = server.core.db.select().from(users).where(eq(users.name, 'marco')).all()
    const marcoId = owner?.id ?? ''
    expect((await change(browser, anna, { roleId: 'owner' })).status).toBe(403)
    expect((await invite(browser, 'owner')).status).toBe(403)
    expect((await change(browser, marcoId, { state: 'blocked' })).status).toBe(403)
    expect((await removePerson(browser, marcoId, 'Marco')).status).toBe(403)
    const reset = { action: 'person.reset_factors', object: marcoId }
    const factors = await browser.confirmed(reset, 'DELETE', `/api/people/${marcoId}/factors`)
    expect(factors.body).toEqual({ code: 'forbidden' })
    expect((await browser.post(`/api/people/${marcoId}/way-back`)).status).toBe(403)
    expect((await change(marco, id, { roleId: 'owner' })).status).toBe(200)
  })

  it('never run out', async () => {
    const [owner] = server.core.db.select().from(users).all()
    const id = owner?.id ?? ''
    for (const body of [{ roleId: 'admin' }, { state: 'blocked' }]) {
      expect((await change(marco, id, body)).body).toEqual({
        code: 'conflict',
        detail: 'last_owner',
      })
    }
    expect((await removePerson(marco, id, 'Marco')).status).toBe(409)
  })
})

describe('SECURITY 4: nobody gives what they do not have', () => {
  const never = { app: 'pve', area: 'guest', action: 'delete', effect: 'never' }
  const all = { app: 'pve', action: 'manage', effect: 'allow' }

  it('neither directly nor in a detour', async () => {
    const { browser, id } = await admin()
    const anna = await addPerson(server)
    const ban = await add(marco, '/api/grants', { ...never, userId: id })
    expect(ban.status).toBe(200)

    expect((await add(browser, '/api/grants', { ...all, userId: anna })).status).toBe(403)
    expect((await browser.delete(`/api/grants/${ban.id}`)).status).toBe(403)
    // A role without the ban, for somebody else or themselves.
    expect((await browser.patch(`/api/people/${anna}`, { roleId: 'admin' })).status).toBe(403)
    expect((await browser.patch(`/api/people/${id}`, { roleId: 'member' })).status).toBe(403)
    expect((await invite(browser, 'admin')).status).toBe(403)
    // A group that holds the whole.
    const group = await add(marco, '/api/groups', { name: 'Everything' })
    await add(marco, '/api/grants', { ...all, groupId: group.id })
    expect((await browser.patch(`/api/people/${anna}`, { groupIds: [group.id] })).status).toBe(403)
    expect((await invite(browser, 'member', [group.id])).status).toBe(403)

    const small = { ...all, action: 'see', userId: anna }
    expect((await add(browser, '/api/grants', small)).status).toBe(200)
  })

  it('and a group with a ban cannot simply be deleted by the banned', async () => {
    const { browser, id } = await admin()
    const group = await add(marco, '/api/groups', { name: 'Careful' })
    await add(marco, '/api/grants', { ...never, groupId: group.id })
    await marco.patch(`/api/people/${id}`, { groupIds: [group.id] })
    expect((await browser.delete(`/api/groups/${group.id}`)).status).toBe(403)
    expect(server.core.db.select().from(grants).all()).toHaveLength(1)
    expect((await marco.delete(`/api/groups/${group.id}`)).status).toBe(200)
  })
})

describe('roles', () => {
  it('can be copied with their rights and changed, the four built-in ones stay', async () => {
    await add(marco, '/api/grants', { app: 'pve', action: 'see', effect: 'allow', roleId: 'guest' })
    const { id } = await add(marco, '/api/roles', { from: 'guest', name: 'Neighbour' })
    const list = async () =>
      (await marco.get('/api/roles')).body as {
        roles: { id: string }[]
        grants: { roleId: string }[]
      }
    expect((await list()).grants.map(({ roleId }) => roleId)).toEqual(['guest', id])
    expect((await marco.patch(`/api/roles/${id}`, { name: 'Friend' })).status).toBe(200)
    expect((await marco.patch('/api/roles/guest', { name: 'Friend' })).status).toBe(409)
    expect((await marco.patch('/api/roles/admin', { factorDemanded: false })).status).toBe(409)
    expect((await marco.delete('/api/roles/guest')).status).toBe(409)
    expect((await add(marco, '/api/roles', { from: 'owner', name: 'Me too' })).status).toBe(409)
    const anna = await addPerson(server, 'Anna', id)
    expect((await marco.delete(`/api/roles/${id}`)).body).toMatchObject({ detail: 'in_use' })
    await removePerson(marco, anna, 'Anna')
    expect((await marco.delete(`/api/roles/${id}`)).status).toBe(200)
  })

  it('can demand a second factor from others (D37)', async () => {
    await marco.patch('/api/roles/member', { factorDemanded: true })
    await addPerson(server)
    expect((await signIn(server.browser())).body).toMatchObject({ state: 'factor' })
  })
})

describe('looking through the eyes of somebody else', () => {
  it('shows what they see and changes nothing', async () => {
    const anna = await addPerson(server)
    marco.headers = { 'x-view-as': `person:${anna}` }
    expect((await marco.get('/api/session')).body).toMatchObject({
      me: { name: 'anna', viewingAs: true, role: { base: 'member' } },
    })
    expect((await marco.get('/api/people')).status).toBe(403)
    const change = await marco.post('/api/me/recovery-codes')
    expect(change.body).toEqual({ code: 'forbidden', detail: 'viewing_as' })
    marco.headers = {}
    expect((await marco.get('/api/people')).status).toBe(200)
  })

  it('is for admins, and not with the eyes of an owner', async () => {
    const { browser } = await admin()
    browser.headers = { 'x-view-as': 'role:owner' }
    expect((await browser.get('/api/session')).status).toBe(403)
    await addPerson(server)
    const anna = server.browser()
    await signIn(anna)
    anna.headers = { 'x-view-as': 'role:admin' }
    expect((await anna.get('/api/people')).status).toBe(403)
  })
})

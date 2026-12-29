import { afterAll, beforeAll, expect, it } from 'vitest'
import { Keycloak } from '../testing/keycloak.ts'
import { setUpOwner, startTestServer, type Browser, type TestServer } from '../testing/server.ts'

let server: TestServer
let marco: Browser
let keycloak: Keycloak
let id = ''

beforeAll(async () => {
  keycloak = new Keycloak()
  server = await startTestServer({ real: true })
  ;({ browser: marco } = await setUpOwner(server))
  await keycloak.start(`${server.core.origin.origin}/sign-in/back`, {
    Berta: ['family', 'admins'],
    Carla: [],
    Marco: ['family'],
  })
})
afterAll(async () => {
  await keycloak.stop()
  await server.close()
})

async function travel(browser: Browser, name: string, purpose = 'sign-in') {
  const { body } = await browser.post(`/api/sso/${purpose}`, { provider: id })
  const search = await keycloak.visit((body as { url: string }).url, name)
  return browser.post('/api/sso/back', { search })
}

it('is added after its certificate was confirmed, and not before', async () => {
  const provider = {
    ...{ name: 'Keycloak', issuer: keycloak.issuer, clientId: keycloak.clientId },
    ...{ clientSecret: keycloak.secret, secondFactor: false, groupsClaim: 'groups' },
    roleByGroup: [{ group: 'family', roleId: 'member' }],
    newPeopleRoleId: 'guest',
  }
  const add = (fingerprint: string | null) =>
    marco.post('/api/identity-providers', { ...provider, fingerprint })
  expect((await add(null)).body).toEqual({ code: 'certificate_unknown' })
  const seen = await marco.post('/api/certificate', { address: keycloak.issuer })
  const { fingerprint } = seen.body as { fingerprint: string }
  expect((await add(fingerprint.replaceAll(/[\dA-F]/g, '0'))).body).toEqual({
    code: 'certificate_changed',
  })
  const added = await add(fingerprint)
  expect(added.status).toBe(200)
  ;({ id } = added.body as { id: string })
})

it('lets people in with the role of their groups', async () => {
  const berta = await travel(server.browser(), 'Berta')
  expect(berta.body).toMatchObject({
    session: { state: 'signed_in', me: { displayName: 'Berta Muster', role: { id: 'member' } } },
  })
  const carla = await travel(server.browser(), 'Carla')
  expect(carla.body).toMatchObject({ session: { me: { role: { id: 'guest' } } } })
})

it('links the owner, asks for the second factor, and proves again who it is', async () => {
  expect((await travel(marco, 'Marco', 'link')).body).toMatchObject({ purpose: 'link' })
  expect((await travel(server.browser(), 'Marco')).body).toMatchObject({
    session: { state: 'code' },
  })
  expect((await travel(marco, 'Marco', 'proof')).body).toMatchObject({ purpose: 'proof' })
  // Somebody else at the same browser cannot prove it.
  expect((await travel(marco, 'Berta', 'proof')).body).toEqual({ code: 'wrong' })
})

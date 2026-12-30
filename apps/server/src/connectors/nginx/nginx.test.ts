import type {
  AlertsView,
  TaskDetails,
  WebCertificates,
  WebReplies,
  WebServer,
} from '@let-there-be/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { startNginx, type FakeNginx } from '../../../../../fakes/nginx/index.ts'
import { saveCredentials } from '../../core/credentials.ts'
import {
  addConnection,
  setUpOwner,
  startTestServer,
  type TestServer,
} from '../../testing/server.ts'
import { speaksWithNginx } from './suite.ts'

speaksWithNginx('NGINX with one folder', () => startNginx())
speaksWithNginx('NGINX as Debian brings it', () => startNginx({ asDebian: true }))

let agent: FakeNginx
let server: TestServer
beforeEach(async () => {
  agent = await startNginx()
  server = await startTestServer()
  addConnection(server, { id: 'nginx', connector: 'nginx', address: agent.address.href })
  saveCredentials(server.core, { connectionId: 'nginx', userId: null }, { secret: agent.secret })
})
afterEach(async () => {
  await server.close()
  await agent.close()
})

it('shows sites that somebody has written, and who does not answer', async () => {
  const { browser } = await setUpOwner(server)
  const found = (await browser.get('/api/apps/nginx/reads/server')).body as WebServer
  expect(found.sites).toMatchObject([
    { names: ['wiki.example.ch'], kind: 'foreign', isOn: true, form: null },
  ])
  agent.silent.add('http://10.0.0.30:3000')
  const { targets } = (await browser.get('/api/apps/nginx/reads/replies')).body as WebReplies
  expect(targets).toEqual([{ target: 'http://10.0.0.30:3000', works: false }])
})

it('never hands out a private key', async () => {
  const { browser } = await setUpOwner(server)
  const path = '/etc/nginx/key.pem'
  agent.files.set(path, { text: '-----BEGIN PRIVATE KEY-----\n', link: '' })
  const { body } = await browser.get(`/api/apps/nginx/reads/file?path=${encodeURIComponent(path)}`)
  expect(body).toMatchObject({ text: null })
})

const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

it('gets a certificate, says what happens meanwhile, and warns when one runs out', async () => {
  const { browser } = await setUpOwner(server)
  server.tasks.start()
  const act = (id: string, body: object) => browser.post(`/api/apps/nginx/actions/${id}`, body)
  const over = async (answer: { body: unknown }) => {
    const { task } = answer.body as { task: string }
    return vi.waitFor(async () => {
      const found = (await browser.get(`/api/tasks/${task}`)).body as TaskDetails
      expect(found.state).not.toBe('running')
      return found
    }, 5000)
  }
  const wish = { name: 'home', names: ['home.example.ch', '*.home.example.ch'], how: 'dns' }
  expect(await over(await act('certificate.get', wish))).toMatchObject({
    ...{ state: 'failed', problem: { code: 'conflict', detail: 'no_way' } },
  })
  await act('certificate.way', {
    ...{ authority: '', root: '', email: '', provider: 'cloudflare', resolvers: [], wait: 0 },
    values: { CF_DNS_API_TOKEN: 'x' },
  })
  agent.refuses = 'cloudflare: Invalid access token'
  const refused = await over(await act('certificate.get', wish))
  expect(refused).toMatchObject({ problem: { code: 'refused', detail: 'certificate_failed' } })
  expect(JSON.stringify(refused.log)).toContain('Invalid access token')
  agent.refuses = ''
  expect(await over(await act('certificate.get', wish))).toMatchObject({ state: 'done' })
  const seen = async () =>
    ((await browser.get('/api/apps/nginx/reads/certificates')).body as WebCertificates).certificates
  expect(await seen()).toMatchObject([{ name: 'home', how: 'dns', isLate: false, problem: '' }])

  const alerts = async () =>
    ((await browser.get('/api/alerts')).body as AlertsView).open
      .filter(({ kind }) => kind.startsWith('certificate'))
      .map(({ kind, thing }) => [kind, thing])
  const look = async () => {
    server.wait({ minutes: 2 })
    await server.apps.watch.run(server.core, new AbortController().signal)
    await server.apps.settled()
  }
  await look()
  expect(await alerts()).toEqual([])
  const [one] = agent.certificates
  if (!one) throw new Error('there is none')
  one.problem = 'it did not work'
  await look()
  expect(await alerts()).toEqual([['certificate_failed', 'home']])
  Object.assign(one, { from: later(-80), until: later(10) })
  await look()
  expect(await alerts()).toEqual([['certificate_ends', 'home']])
  Object.assign(one, { from: later(0), until: later(90), problem: '' })
  await look()
  expect(await alerts()).toEqual([])
})

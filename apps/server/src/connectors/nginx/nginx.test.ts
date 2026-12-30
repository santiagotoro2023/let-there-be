import type { WebReplies, WebServer } from '@let-there-be/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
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

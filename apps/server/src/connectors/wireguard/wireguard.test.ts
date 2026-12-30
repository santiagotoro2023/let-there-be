import type { VpnServer } from '@let-there-be/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startWireguard, type FakeWireguard } from '../../../../../fakes/wireguard/index.ts'
import { saveCredentials } from '../../core/credentials.ts'
import {
  addConnection,
  setUpOwner,
  startTestServer,
  type TestServer,
} from '../../testing/server.ts'
import { speaksWithWireguard } from './suite.ts'

speaksWithWireguard(() => startWireguard())

describe('whoever comes through the VPN', () => {
  let agent: FakeWireguard
  let server: TestServer
  beforeEach(async () => {
    agent = await startWireguard()
    server = await startTestServer()
    addConnection(server, {
      ...{ id: 'wireguard', connector: 'wireguard', address: agent.address.href },
    })
    const { secret } = agent
    saveCredentials(server.core, { connectionId: 'wireguard', userId: null }, { secret })
    agent.settings.advice.endpoint = 'home.example.com'
  })
  afterEach(async () => {
    await server.close()
    await agent.close()
  })

  it('cannot turn off what could be their own device', async () => {
    const { browser } = await setUpOwner(server)
    const wish = {
      ...{ name: 'Phone', person: '', on: true, networks: [], keepalive: 0, addresses: [] },
      reach: { kind: 'everything', places: [] },
    }
    const run = (action: string, body: object) =>
      browser.post(`/api/apps/wireguard/actions/${action}`, body)
    await run('device.add', wish)
    const read = await browser.get('/api/apps/wireguard/reads/server')
    const id = (read.body as VpnServer).devices[0]?.id
    const off = { ...wish, id, on: false }
    agent.connect('Phone')
    // All of a VPN's devices come from the address of its machine.
    browser.address = '127.0.0.1'
    expect((await run('device.change', off)).body).toMatchObject({
      ...{ code: 'conflict', detail: 'own_way' },
    })
    // A new name takes nothing away.
    expect((await run('device.change', { ...wish, id, name: 'My phone' })).status).toBe(200)
    browser.address = '192.168.1.20'
    expect((await run('device.change', off)).status).toBe(200)
  })
})

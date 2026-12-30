import type { VpnDevice, VpnServer, VpnServerWish } from '@let-there-be/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { saveCredentials } from '../../core/credentials.ts'
import {
  addConnection,
  setUpOwner,
  startTestServer,
  type Browser,
  type TestServer,
} from '../../testing/server.ts'

/**
 * What our side expects of the agent beside a WireGuard, through our own API. Runs against the fake with
 * every check, and against the real one by hand, so that both stay the same. Nobody must use that VPN.
 */
export function speaksWithWireguard(
  open: () => Promise<{
    address: URL
    secret: string
    fingerprint?: string
    close: () => Promise<void>
  }>,
): void {
  describe('WireGuard', () => {
    let server: TestServer
    let owner: Browser
    let close: () => Promise<void>

    beforeAll(async () => {
      const agent = await open()
      close = agent.close
      server = await startTestServer()
      owner = (await setUpOwner(server)).browser
      const { address, fingerprint = null, secret } = agent
      addConnection(server, {
        ...{ id: 'wireguard', connector: 'wireguard', address: address.href, fingerprint },
      })
      saveCredentials(server.core, { connectionId: 'wireguard', userId: null }, { secret })
      for (const { id, name } of (await now()).devices)
        await sure('device.delete', id, { id }, name)
    })
    afterAll(async () => {
      await server.close()
      await close()
    })

    const now = async () => (await owner.get('/api/apps/wireguard/reads/server')).body as VpnServer
    const run = (action: string, body: object) =>
      owner.post(`/api/apps/wireguard/actions/${action}`, body)
    const sure = async (action: string, object: string, body: object, typed?: string) => {
      const deed = { action: `wireguard.${action}`, object: `wireguard/${object}` }
      const answer = await owner.post('/api/confirmations', { ...deed, ...(typed && { typed }) })
      owner.headers = { 'x-confirmation': (answer.body as { token: string }).token }
      const done = await run(action, body)
      owner.headers = {}
      return done
    }
    const settings = async (more: Partial<VpnServerWish>) => {
      const { digest, addresses, port, mtu } = await now()
      return { digest, addresses, port, mtu, ...more }
    }
    const set = async (more: Partial<VpnServerWish>) =>
      sure('server.change', 'server', await settings(more))
    const keep = async (answer: 'keep' | 'back') =>
      run(`server.${answer}`, { id: (await now()).waiting?.id })
    const wish = (more: object = {}) => ({
      ...{ name: 'Phone', person: 'Marco', networks: [], keepalive: 0, addresses: [] },
      ...{ reach: { kind: 'everything', places: [] }, ...more },
    })
    const device = async (name: string): Promise<VpnDevice> => {
      const found = (await now()).devices.find((one) => one.name === name)
      if (!found) throw new Error(`no device ${name}`)
      return found
    }

    it('changes the server, and goes back if somebody says so', async () => {
      const before = await now()
      expect(before).toMatchObject({ isRunning: true, isForwarding: true, waiting: null })
      expect((await set({ port: 51999 })).status).toBe(200)
      const during = await now()
      expect(during.port).toBe(51999)
      expect(during.waiting?.secondsLeft).toBeGreaterThan(50)
      expect((await run('device.add', { ...wish(), on: true })).body).toMatchObject({
        ...{ code: 'conflict', detail: 'change_waiting' },
      })
      expect((await keep('back')).status).toBe(200)
      expect(await now()).toMatchObject({ port: before.port, waiting: null })
    })

    it('tells devices something else without cutting anybody off', async () => {
      const { digest, networks, resolvers } = await now()
      expect({ networks, resolvers }).toEqual({
        networks: [expect.stringMatching(/^[\d.]+\/\d+$/)],
        resolvers: expect.arrayContaining([expect.stringMatching(/^[\d.]+$/)]) as string[],
      })
      const advice = { digest, endpoint: 'home.example.com', dns: ['10.94.17.1'], routes: [] }
      expect((await run('server.advice', advice)).status).toBe(200)
      expect(await now()).toMatchObject({ endpoint: 'home.example.com', waiting: null })
      expect((await run('server.advice', advice)).body).toMatchObject({ detail: 'file_changed' })
    })

    it('refuses a change that is based on an older file', async () => {
      const answer = await set({ digest: 'older', port: 51821 })
      expect(answer.body).toMatchObject({ code: 'conflict', detail: 'file_changed' })
    })

    it('makes a device, tells its secret once, and writes it down nowhere', async () => {
      const { told } = (await run('device.add', { ...wish(), on: true })).body as { told: string }
      expect(told).toMatch(/^\[Interface\]\nPrivateKey = .{43}=\nAddress = [\d.]+\/32\nDNS = /)
      expect(told).toContain('Endpoint = home.example.com:51820\n')
      const secret = /PrivateKey = (.*)/.exec(told)?.[1] ?? '?'
      expect(JSON.stringify([await now(), server.logged()])).not.toContain(secret)
      expect(await device('Phone')).toMatchObject({
        ...{ person: 'Marco', on: true, isConnected: false, lastSeen: null, isForeign: false },
      })
      const again = await run('device.add', {
        ...wish({ addresses: (await device('Phone')).addresses }),
        on: true,
      })
      expect(again.body).toMatchObject({ code: 'conflict', detail: 'address_clash' })
    })

    it('changes a device, gives it a new key, and deletes it', async () => {
      const { id, publicKey } = await device('Phone')
      const reach = { kind: 'chosen', places: ['192.0.2.7'] }
      expect((await sure('device.off', id, { id })).status).toBe(200)
      expect(
        (
          await run('device.change', {
            ...wish({ name: 'Tablet', reach }),
            id,
          })
        ).status,
      ).toBe(200)
      expect(await device('Tablet')).toMatchObject({
        ...{ id, on: false, reach: { kind: 'chosen', places: ['192.0.2.7/32'] } },
      })
      const { told } = (await sure('device.key', id, { id })).body as { told: string }
      expect(told).toContain('PrivateKey')
      expect((await device('Tablet')).publicKey).not.toBe(publicKey)
      expect((await run('device.delete', { id })).status).toBe(403)
      expect((await sure('device.delete', id, { id }, 'Tablet')).status).toBe(200)
      expect((await now()).devices).toEqual([])
    })

    it('gives the server a new key', async () => {
      const { publicKey, machine } = await now()
      expect((await sure('server.key', 'server', {}, machine)).status).toBe(200)
      await keep('keep')
      expect((await now()).publicKey).not.toBe(publicKey)
    })

    it('has the traffic of a device by the minute', async () => {
      const { status, body } = await owner.get('/api/apps/wireguard/reads/history?id=nobody')
      expect({ status, body }).toEqual({ status: 200, body: { times: [], received: [], sent: [] } })
    })
  })
}

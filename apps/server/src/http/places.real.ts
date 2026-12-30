import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { App, HostNetwork, Machine, TaskDetails, VpnServer } from '@let-there-be/shared'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { lookAtCertificate } from '../core/http.ts'
import { setUpOwner, startTestServer, type Browser, type TestServer } from '../testing/server.ts'

// From nothing to a device in the VPN, on the Proxmox of the test lab (scripts/testlab/up.sh). Needs
// `scripts/build-agent.sh` before, and the image that scripts/test-agent.sh makes.
const root = join(import.meta.dirname, '../../../..')
const lab = 'let-there-be-test'
const shell = (line: string) =>
  execFileSync('bash', [join(root, 'scripts/testlab/shell.sh'), line], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
    .toString()
    .trim()

let server: TestServer
let owner: Browser
beforeAll(async () => {
  expect(shell('hostname')).toBe(lab)
  server = await startTestServer({ real: true })
  server.tasks.start()
  owner = (await setUpOwner(server)).browser
  const [token = '', secret = ''] = readFileSync(join(root, '.testlab/explore.token'), 'utf8')
    .trim()
    .split('=')
  const address = 'https://172.30.77.10:8006/'
  const { fingerprint } = await lookAtCertificate(new URL(address))
  const { status } = await owner.post('/api/apps', {
    ...{ name: 'Proxmox', entry: 'proxmox', category: 'machines', address, fingerprint },
    ...{ embed: false, roleIds: [], groupIds: [], credentials: { token, secret } },
  })
  expect(status).toBe(200)
})
afterAll(() => server.close())

const read = async (app: string, what: string) =>
  (await owner.get(`/api/apps/${app}/reads/${what}`)).body
const machine = async () =>
  ((await read('proxmox', 'machines')) as { machines: Machine[] }).machines.find(
    ({ name }) => name === 'vpn',
  )

it('makes a machine, and a device reaches it through the VPN', { timeout: 900_000 }, async () => {
  expect(await machine()).toBeUndefined()
  const { networks } = (await read('proxmox', 'images')) as { networks: HostNetwork[] }
  const { address: network, gateway, name: bridge, node } = networks[0] ?? {}
  const free = await owner.post('/api/hosts/free-address', { network, gateway })
  const { address } = free.body as { address: string }
  const { body } = await owner.post('/api/hosts/places', {
    ...{ host: 'proxmox', module: 'wireguard', name: 'vpn', node, bridge, gateway },
    ...{ storage: 'local-lvm', address: `${address}/24` },
  })
  const { task } = body as { task: string }
  try {
    const done = await vi.waitFor(
      async () => {
        const found = (await owner.get(`/api/tasks/${task}`)).body as TaskDetails
        if (found.state === 'running') throw new Error('still running')
        return found
      },
      { timeout: 800_000, interval: 3000 },
    )
    expect(done, JSON.stringify(done.log.slice(-15))).toMatchObject({ state: 'done' })

    const { apps } = (await owner.get('/api/apps')).body as { apps: App[] }
    expect(apps.find(({ id }) => id === 'wireguard')?.address).toContain(address)
    const { digest } = (await read('wireguard', 'server')) as VpnServer
    const act = async (action: string, input: object) => {
      const answer = await owner.post(`/api/apps/wireguard/actions/${action}`, input)
      expect(answer).toMatchObject({ status: 200 })
      return answer.body as { told?: string }
    }
    await act('server.advice', { digest, endpoint: address, dns: [], routes: ['10.0.0.0/8'] })
    const { told } = await act('device.add', {
      ...{ name: 'phone', person: '', on: true, addresses: [], networks: [], keepalive: 0 },
      reach: { kind: 'everything', places: [] },
    })
    const { addresses } = (await read('wireguard', 'server')) as VpnServer
    const inside = addresses[0]?.split('/')[0] ?? ''
    const client = `exec 2>&1; umask 077; mkdir -p /etc/wireguard; cat >/etc/wireguard/phone.conf; wg-quick up phone && ping -c 3 -W 5 ${inside}`
    const phone = spawnSync(
      'docker',
      [
        ...['run', '--rm', '-i', '--network', 'let-there-be-testlab', '--cap-add', 'NET_ADMIN'],
        ...['let-there-be-agent-test', 'sh', '-c', client],
      ],
      { input: told },
    )
    expect(phone.stdout.toString()).toContain('3 received')
    // Nobody else gets in the way we came.
    const id = (await machine())?.id ?? ''
    expect(shell(`qm guest exec ${id} -- ls -A /home/debian/.ssh`)).not.toContain('authorized_keys')
  } finally {
    // The host's name was checked above, and only what this test has made goes.
    const id = (await machine())?.id
    if (id) shell(`qm stop ${id}; qm destroy ${id} --purge`)
  }
})

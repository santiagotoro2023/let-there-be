import about from '../../package.json' with { type: 'json' }
import { startProxmox, type FakeProxmox } from '../../fakes/proxmox/index.ts'
import { startWireguard, type FakeWireguard } from '../../fakes/wireguard/index.ts'
import { connect, type Resident } from '../house.ts'
import { accessible, expect, test, title } from './test.ts'

let vpn: FakeWireguard
let host: FakeProxmox
test.beforeEach(async () => {
  // With the address of the browser, it would look as if somebody was in the VPN themselves.
  ;[vpn, host] = await Promise.all([startWireguard({ at: '127.0.0.2' }), startProxmox()])
})
test.afterEach(() => Promise.all([vpn.close(), host.close()]))
const connected = (owner: Resident) =>
  connect(owner, {
    ...{ name: 'WireGuard', entry: 'wireguard', category: 'network' },
    ...{ address: vpn.address.href, credentials: { secret: vpn.secret } },
  })
/** As if somebody had answered the question of the guide already. */
const reachable = () => {
  vpn.settings.advice = {
    ...{ endpoint: 'home.example.com', dns: ['192.168.1.1'] },
    routes: ['10.94.17.0/24', '192.168.1.0/24'],
  }
}

test('the guide leads from nothing to a phone that is connected', async ({ as, empty }) => {
  const marco = await empty.setUp()
  const page = await as(marco)
  await page.goto('/add/wireguard')
  await page.getByRole('link', { name: 'Set up WireGuard' }).click()
  await expect(title(page)).toHaveText('Where should the VPN run?')
  await expect(page.getByText('For this, connect your Proxmox first.')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(title(page)).toHaveText('Paste one line on that machine')
  await expect(page.getByLabel('Line for the shell')).toContainText('curl ')
  await accessible(page)
  // What the machine does with the line is tested in hosts.test.ts. Here it only turns up.
  await page.route('**/api/hosts/pairings/*', async (route) => {
    const answer = await route.fetch()
    const json = { ...((await answer.json()) as object), app: 'wireguard' }
    await route.fulfill({ response: answer, json })
  })
  await connected(marco)

  await expect(title(page)).toHaveText('How is your home found from outside?')
  await page.getByRole('button', { name: 'Find my public address' }).click()
  await expect(page.getByLabel('Your address from outside')).toHaveValue('203.0.113.20')
  await expect(page.getByText(/UDP port 51820 to 127\.0\.0\.2/)).toBeVisible()
  await accessible(page)
  await page.getByLabel('Your address from outside').fill('https://home.example.com')
  await expect(page.getByText(/^This is neither a name nor an address/)).toBeVisible()
  await page.getByLabel('Your address from outside').fill('home.example.com')
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(title(page)).toHaveText('Which device comes first?')
  expect(vpn.settings.advice).toEqual({
    ...{ endpoint: 'home.example.com', dns: ['192.168.1.1'] },
    routes: ['10.94.17.0/24', '192.168.1.0/24'],
  })
  await page.getByLabel('Name of the device').fill('My phone')
  await accessible(page)
  await page.getByRole('button', { name: 'Add device' }).click()
  await expect(title(page)).toHaveText('Connect My phone')
  await expect(page.getByRole('img', { name: /^Code with the connection/ })).toBeVisible()
  await accessible(page)
  expect(vpn.devices).toMatchObject([{ name: 'My phone', person: 'Marco', on: true }])
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(title(page)).toHaveText('WireGuard')
  await expect(page.getByRole('main').getByRole('link', { name: 'My phone' })).toBeVisible()
})

test('the guide makes a small machine on the host, and says why if it cannot', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connect(marco, {
    ...{ name: 'Proxmox', entry: 'proxmox', category: 'machines', address: host.address.href },
    credentials: host.credentials,
  })
  const page = await as(marco)
  // Nobody can get into a pretended machine, and looking for a free address would ask real neighbours.
  await page.route('**/api/hosts/free-address', (route) =>
    route.fulfill({ json: { address: '192.168.1.250' } }),
  )
  let asked: unknown
  await page.route('**/api/hosts/places', (route) => {
    asked = route.request().postDataJSON()
    return route.fulfill({ json: { task: 'made' } })
  })
  let state = 'running'
  await page.route('**/api/tasks/made', (route) => {
    const steps = ['image', 'number', 'machine', 'agent'].map((id, at) => ({
      ...{ id, startedAt: null, endedAt: null },
      state: at < 2 ? 'done' : at === 2 ? 'running' : 'waiting',
    }))
    const problem =
      state === 'failed' ? { code: 'conflict', detail: 'address_used', undoing: false } : null
    return route.fulfill({
      json: {
        ...{ id: 'made', kind: 'host.place', app: null, thing: 'vpn', state, steps, problem },
        ...{ createdAt: '2026-12-30T10:00:00.000Z', endedAt: null, progress: null },
        ...{ canUndo: true, canRepeat: state === 'failed', log: [] },
      },
    })
  })
  await page.goto('/guide/wireguard/where')
  await expect(page.getByRole('radio', { name: /machine of its own on Proxmox/ })).toBeChecked()
  await accessible(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(title(page)).toHaveText('What is it called, and where is it?')
  await expect(page.getByLabel('Address in your home network')).toHaveValue(/^192\.168\.1\.250\//)
  // Everybody names machines in their own way.
  const name = page.getByLabel('Name of the machine')
  await expect(name).toHaveValue('vpn')
  await name.fill('my_vpn')
  await expect(page.getByText(/^Letters, digits and hyphens/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Set it up' })).toBeDisabled()
  await name.fill('ch-zrh-vpn-01')
  await accessible(page)
  await page.getByRole('button', { name: 'Set it up' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Make the machine, ' })).toBeVisible()
  expect(asked).toMatchObject({
    ...{ host: 'proxmox', module: 'wireguard', node: 'let-there-be-test' },
    name: 'ch-zrh-vpn-01',
  })
  await accessible(page)
  // It goes on without anybody, so a reload loses nothing.
  await page.reload()
  await expect(page.getByRole('listitem').filter({ hasText: 'Make the machine, ' })).toBeVisible()
  state = 'failed'
  await expect(page.getByText(/^Another device in your network has this address/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  await accessible(page)
  state = 'undone'
  await expect(title(page)).toHaveText('What is it called, and where is it?')
})

test('a device is added, limited, given a new key and deleted', async ({ as, empty }) => {
  reachable()
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/wireguard')
  await expect(page.getByRole('heading', { name: 'No devices yet' })).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'New device' }).click()
  const sheet = page.getByRole('dialog', { name: 'New device' })
  await sheet.getByLabel('Name of the device').fill('Tablet of Anna')
  await sheet.getByRole('radio', { name: 'Only some machines' }).click()
  await sheet.getByLabel('Other addresses').fill('192.168.1.20\nnowhere')
  await expect(sheet.getByText('"nowhere" is not an address.')).toBeVisible()
  await sheet.getByLabel('Other addresses').fill('192.168.1.20')
  await accessible(page)
  await sheet.getByRole('button', { name: 'Add device' }).click()
  const file = page.getByRole('dialog', { name: 'Connect Tablet of Anna' })
  await expect(file.getByRole('img', { name: /^Code with/ })).toBeVisible()
  await accessible(page)
  await file.getByRole('button', { name: 'Linux' }).click()
  const saved = page.waitForEvent('download')
  await file.getByRole('button', { name: 'Save file' }).click()
  // WireGuard takes at most 15 letters for the name of a connection.
  expect((await saved).suggestedFilename()).toMatch(/^[\w-]{1,15}\.conf$/)
  await file.getByRole('button', { name: 'Done' }).click()

  vpn.connect('Tablet of Anna')
  await page.reload()
  await expect(page.getByRole('main').getByText('Connected', { exact: true })).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'Tablet of Anna' }).click()
  await expect(title(page)).toHaveText('Tablet of Anna')
  await expect(page.getByText('198.51.100.7:40112')).toBeVisible()
  await accessible(page)
  await page.getByRole('radio', { name: 'Only the internet' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(() => vpn.devices[0]?.reach.kind).toBe('internet')
  await page.getByRole('switch', { name: 'May connect' }).click()
  await page.getByRole('button', { name: 'Turn off' }).click()
  await expect.poll(() => vpn.devices[0]?.on).toBe(false)

  const before = vpn.devices[0]?.publicKey
  await page.getByRole('button', { name: 'Actions for Tablet of Anna' }).click()
  await page.getByRole('menuitem', { name: 'New key' }).click()
  await page.getByRole('button', { name: 'New key', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  expect(vpn.devices[0]?.publicKey).not.toBe(before)
  await page.getByRole('button', { name: 'Actions for Tablet of Anna' }).click()
  await page.getByRole('menuitem', { name: 'Delete device' }).click()
  const question = page.getByRole('dialog', { name: 'Delete Tablet of Anna?' })
  await question.getByRole('textbox').fill('Tablet of Anna')
  await question.getByRole('button', { name: 'Delete device' }).click()
  await expect(page.getByRole('heading', { name: 'No devices yet' })).toBeVisible()
  expect(vpn.devices).toEqual([])
})

test('a change of the server waits for an answer on every page', async ({ as, empty }) => {
  reachable()
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/wireguard/server')
  await expect(title(page)).toHaveText('Server')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(page.getByText('Your public address is 203.0.113.20')).toBeVisible()
  await accessible(page)

  const change = async (port: string) => {
    await page.getByLabel('Port', { exact: true }).fill(port)
    await page.getByRole('button', { name: 'Apply' }).click()
    const question = page.getByRole('dialog', { name: 'Change the network of the VPN?' })
    await question.getByRole('button', { name: 'Apply' }).click()
    await expect(page.getByText('Does everything still work?')).toBeVisible()
  }
  await change('51821')
  expect(vpn.settings.port).toBe(51821)
  await accessible(page)
  await page.goto('/a/wireguard')
  await expect(page.getByText(/^The new settings are in use/)).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Does everything still work?')).toBeHidden()
  expect(vpn.settings.port).toBe(51820)

  await page.goto('/a/wireguard/server')
  await change('51822')
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByText('Does everything still work?')).toBeHidden()
  expect(vpn.settings.port).toBe(51822)
})

test('an agent that somebody has installed is renewed by hand after an update', async ({
  as,
  empty,
}) => {
  vpn.version = '0.0.1'
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/wireguard/settings')
  await expect(page.getByText('Version 0.0.1')).toBeVisible()
  await expect(page.getByText(/^Older than Let There Be\. You installed it by hand/)).toBeVisible()
  await accessible(page)
  await page.goto('/alerts')
  await expect(page.getByText(/^The agent of WireGuard is older than/)).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'See why' }).click()
  await page.getByRole('button', { name: 'Renew', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Renew the agent of WireGuard' })
  await expect(sheet.getByLabel('Line for the shell')).toContainText('curl ')
  await accessible(page)
  // What the machine does with the line is tested in places.real.ts.
  vpn.version = about.version
  await page.route('**/api/hosts/pairings/*', async (route) => {
    const answer = await route.fetch()
    const json = { ...((await answer.json()) as object), app: 'wireguard' }
    await route.fulfill({ response: answer, json })
  })
  await expect(sheet).toBeHidden()
  await expect(page.getByText('Agent renewed')).toBeVisible()
})

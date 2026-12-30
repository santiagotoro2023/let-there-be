import { startProxmox, type FakeProxmox } from '../../fakes/proxmox/index.ts'
import { connect, type Resident } from '../house.ts'
import { accessible, expect, showList, test, title } from './test.ts'

let host: FakeProxmox
test.beforeEach(async () => {
  host = await startProxmox()
  host.add({ id: '100', name: 'cloud' })
  host.add({ id: '101', name: 'media', type: 'lxc' })
  host.add({ id: '102', name: 'old-server', status: 'stopped' })
})
test.afterEach(() => host.close())
const connected = (owner: Resident) =>
  connect(owner, {
    ...{ name: 'Proxmox', entry: 'proxmox', category: 'machines', address: host.address.href },
    credentials: host.credentials,
  })

test('machines are listed, started and shut down after a question', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/')
  await expect(page.getByText('2 of 3 running')).toBeVisible()
  await page.goto('/a/proxmox')
  await expect(title(page)).toHaveText('Machines')
  const table = page.getByRole('table', { name: 'Machines' })
  await expect(table.getByRole('row')).toHaveCount(4)
  await accessible(page)

  await table.getByRole('link', { name: 'old-server' }).click()
  await expect(title(page)).toHaveText('old-server')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('main').getByText('Running', { exact: true })).toBeVisible()
  await expect(page.getByText('old-server started')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Shut down' }).click()
  const question = page.getByRole('dialog', { name: 'Shut down old-server?' })
  await accessible(page)
  await question.getByRole('button', { name: 'Shut down' }).click()
  await expect(page.getByRole('main').getByText('Stopped', { exact: true })).toBeVisible()
  await showList(page)
  await page.getByLabel('Search for machines').fill('med')
  await expect(page.getByRole('complementary').getByRole('link', { name: /media/ })).toBeVisible()
})

test('a snapshot is taken and gone back to, a backup is made and deleted', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/machine/100')
  await page.getByRole('tab', { name: 'Snapshots' }).click()
  await page.getByRole('button', { name: 'Take snapshot' }).click()
  await page.getByLabel('Name', { exact: true }).fill('1st')
  await expect(page.getByText(/^Start with a letter/)).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('before-update')
  await accessible(page)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main').getByText('before-update')).toBeVisible()
  await page.getByRole('button', { name: 'Roll back' }).click()
  const back = page.getByRole('dialog', { name: 'Roll cloud back to before-update?' })
  await expect(back.getByRole('button', { name: 'Roll back' })).toBeDisabled()
  await back.getByLabel('Type cloud to confirm').fill('cloud')
  await back.getByRole('button', { name: 'Roll back' }).click()
  await expect(page.getByText('cloud rolled back')).toBeVisible()

  await page.getByRole('tab', { name: 'Backups' }).click()
  await expect(page.getByText('If cloud is lost, nothing brings it back.')).toBeVisible()
  await page.getByRole('button', { name: 'Back up now' }).click()
  const table = page.getByRole('table', { name: 'Backups' })
  await expect(table.getByRole('row')).toHaveCount(2)
  await accessible(page)
  await table.getByRole('button', { name: /^Actions for/ }).click()
  await page.getByRole('menuitem', { name: 'Delete backup' }).click()
  await page.getByLabel('Type cloud to confirm').fill('cloud')
  await page.getByRole('button', { name: 'Delete backup' }).click()
  await expect(page.getByText('No backups yet')).toBeVisible()
  await page.getByRole('tab', { name: 'Tasks' }).click()
  await expect(page.getByRole('table', { name: 'Tasks' }).getByText('vzdump')).toBeVisible()
  await accessible(page)
})

test('every setting can be changed, and what waits for a restart is said', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/machine/100')
  await page.getByRole('tab', { name: 'Settings' }).click()
  await page.getByRole('button', { name: /^Processor cores/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Processor cores' })
  await sheet.getByLabel('Processor cores').fill('many')
  await expect(sheet.getByText('Enter a whole number.')).toBeVisible()
  await sheet.getByLabel('Processor cores').fill('3')
  await accessible(page)
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Waiting for a restart')).toBeVisible()
  await expect(page.getByText('After the restart: 3')).toBeVisible()
  expect(host.machines.get('100')?.waiting).toEqual({ cores: '3' })
  await accessible(page)

  await page.getByRole('combobox', { name: 'Add a setting' }).fill('network card')
  await page.getByRole('option', { name: 'Network card (net)' }).click()
  const card = page.getByRole('dialog', { name: 'Network card 0' })
  await card.getByLabel('Network of the host').fill('vmbr0')
  await card.getByRole('combobox', { name: 'Kind of card' }).click()
  await page.getByRole('option', { name: 'virtio', exact: true }).click()
  await accessible(page)
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card.getByRole('button', { name: 'Save' })).toBeHidden()
  expect(host.machines.get('100')?.config.net0).toBe('virtio,bridge=vmbr0')

  await page.getByRole('button', { name: 'Actions for scsi0' }).click()
  await page.getByRole('menuitem', { name: 'Enlarge' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Enlarge' }).click()
  await expect(page.getByText(/^16\sGiB$/)).toBeVisible()
})

test('a new machine begins with a system that the host downloads', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/new')
  await expect(title(page)).toHaveText('New machine')
  await page.getByRole('button', { name: 'Download another one' }).click()
  const sheet = page.getByRole('dialog', { name: 'Download a ready system' })
  await accessible(page)
  await sheet.getByRole('button', { name: 'Download' }).nth(2).click()
  await expect(page.getByText('Ubuntu 26.04 LTS is on the host')).toBeVisible()
  await page.getByRole('combobox', { name: 'Ready system' }).click()
  await page.getByRole('option', { name: /^ubuntu-26/ }).click()
  await expect(page.getByLabel('User', { exact: true })).toHaveValue('ubuntu')
  await page.getByLabel('Name', { exact: true }).fill('cloud')
  await expect(page.getByText('This name is taken. Choose another one.')).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('games')
  const make = page.getByRole('button', { name: 'Make machine' })
  await expect(make).toBeDisabled()
  await page.getByLabel('SSH keys').fill('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5 marco@desk')
  await accessible(page)
  await make.click()
  await expect(title(page)).toHaveText('Machines')
  await expect(page.getByText('games is ready')).toBeVisible()
  const table = page.getByRole('table', { name: 'Machines' })
  await expect(table.getByRole('link', { name: 'games' })).toBeVisible()
})

test('the hosts show their load, storages, images and tasks', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/hosts')
  await expect(
    page.getByRole('main').getByRole('heading', { name: 'let-there-be-test' }),
  ).toBeVisible()
  await accessible(page)
  await page.getByRole('tab', { name: 'Storages' }).click()
  await expect(page.getByRole('table', { name: 'Storages' }).getByRole('row')).toHaveCount(3)
  await accessible(page)
  await page.getByRole('tab', { name: 'Images' }).click()
  await page.getByRole('button', { name: 'Actions for debian-13-genericcloud-amd64.qcow2' }).click()
  await page.getByRole('menuitem', { name: 'Delete file' }).click()
  await page.getByRole('button', { name: 'Delete file' }).click()
  await expect(page.getByText('debian-13-genericcloud-amd64.qcow2 deleted')).toBeVisible()
  await accessible(page)
  await page.getByRole('tab', { name: 'Tasks' }).click()
  await expect(page.getByRole('table', { name: 'Tasks' })).toBeVisible()
})

test('the guide shows the line, goes on when the host answers, and asks what it runs on', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  const page = await as(marco)
  await page.goto('/add')
  await expect(page.getByText('Set up Proxmox first')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Set up Proxmox' }).click()
  await expect(title(page)).toHaveText('What may Let There Be do on your Proxmox?')
  await expect(page.getByRole('radio', { name: /^Look after its own/ })).toBeChecked()
  await accessible(page)
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(title(page)).toHaveText('Paste one line in Proxmox')
  const line = page.getByLabel('Line for the shell')
  await expect(line).toContainText(/^bash -c "\$\(curl /)
  await accessible(page)
  // Closing nothing and losing nothing: the same line after a reload, and after going back.
  const before = await line.textContent()
  await page.reload()
  await expect(line).toHaveText(before ?? '')
  await page.getByRole('link', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(line).toHaveText(before ?? '')

  // What the host does with the line is tested in hosts.test.ts: a real one answers on port 8006 with
  // a certificate, and that port is not ours to take. Here it only turns up.
  await page.route('**/api/hosts/pairings/*', async (route) => {
    const answer = await route.fetch()
    await route.fulfill({
      response: answer,
      json: { ...((await answer.json()) as object), app: 'proxmox' },
    })
  })
  await connected(marco)
  await expect(title(page)).toHaveText('Is this the one?')
  await expect(page.getByRole('heading', { name: 'let-there-be-test' })).toBeVisible()
  await expect(page.getByRole('meter', { name: 'Memory' })).toBeVisible()
  await accessible(page)
  await page.getByRole('combobox', { name: /^Which machine/ }).click()
  await page.getByRole('option', { name: /^cloud/ }).click()
  await page.getByRole('button', { name: 'Yes, go on' }).click()
  await expect(title(page)).toHaveText('Proxmox is connected')
  await expect(page.getByText(/^Its 3 machines are here now/)).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Show machines' }).click()
  await expect(title(page)).toHaveText('Machines')

  await page.goto('/a/proxmox/settings')
  await page.getByRole('tab', { name: 'Protected machines' }).click()
  await expect(page.getByRole('checkbox', { name: 'cloud' })).toBeDisabled()
  await page.getByRole('checkbox', { name: 'media' }).click()
  await expect(page.getByRole('checkbox', { name: 'media' })).toBeChecked()
  await accessible(page)
  await page.goto('/add')
  await expect(title(page)).toHaveText('Apps')
  await expect(page.getByText('Set up Proxmox first')).toHaveCount(0)
})

test('a host can be typed in, and a wrong key is said at once', async ({ as, empty }) => {
  const marco = await empty.setUp()
  const page = await as(marco)
  await page.goto('/guide/proxmox/rights')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: /^Type in an address/ }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Address').fill(host.address.href)
  await sheet.getByRole('button', { name: 'Check' }).click()
  await sheet.getByLabel('Key ID').fill(host.credentials.token)
  await sheet.getByLabel('Secret').fill('not-this-one')
  await accessible(page)
  await sheet.getByRole('button', { name: 'Add' }).click()
  const refused = page.getByRole('region', { name: 'Notifications' })
  await expect(refused.getByText('Proxmox VE could not be added')).toBeVisible()
  await sheet.getByLabel('Secret').fill(host.credentials.secret)
  await sheet.getByRole('button', { name: 'Add' }).click()
  await expect(title(page)).toHaveText('Is this the one?')
})

test('whoever has no Proxmox is not asked again', async ({ as, empty }) => {
  const marco = await empty.setUp()
  const page = await as(marco)
  await page.goto('/add')
  const kept = page.waitForResponse(
    (answer) => answer.request().method() !== 'GET' && answer.url().includes('/preferences'),
  )
  await page.getByRole('button', { name: 'I have no Proxmox' }).click()
  await expect(page.getByText('Set up Proxmox first')).toHaveCount(0)
  await kept
  await page.reload()
  await expect(title(page)).toHaveText('Apps')
  await expect(page.getByText('Set up Proxmox first')).toHaveCount(0)
})

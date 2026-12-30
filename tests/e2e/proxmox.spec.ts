import type { Page } from '@playwright/test'
import { makeCertificate } from '../../apps/server/src/testing/certificate.ts'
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
  await page.getByRole('searchbox', { name: 'Search for machines' }).fill('med')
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
  // The host gives it an address of its own.
  expect(host.machines.get('100')?.config.net0).toMatch(/^virtio=[\dA-F:]{17},bridge=vmbr0$/)

  await page.getByRole('button', { name: 'Actions for scsi0' }).click()
  await page.getByRole('menuitem', { name: 'Enlarge' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Enlarge' }).click()
  await expect(page.getByText(/^16\sGiB$/)).toBeVisible()
})

test('a graphics card goes to one machine, and nobody else gets it', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/machine/100')
  await page.getByRole('tab', { name: 'Settings' }).click()
  await expect(page.getByText('Slot 01:00. Free')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Give card' }).last().click()
  const ask = page.getByRole('dialog', { name: 'Give the card to cloud?' })
  await expect(ask.getByText(/The machine is started again for this\.$/)).toBeVisible()
  await accessible(page)
  await ask.getByRole('button', { name: 'Give card' }).click()
  await expect(page.getByText('cloud has the card')).toBeVisible()
  await expect(page.getByText('Slot 01:00. This machine has it')).toBeVisible()
  expect(host.machines.get('100')?.config.hostpci0).toMatch(/^mapping=.+-0000-01-00$/)

  // With a card of the host in it, its memory cannot be kept.
  await page.getByRole('tab', { name: 'Snapshots' }).click()
  await page.getByRole('button', { name: 'Take snapshot' }).click()
  await expect(page.getByRole('checkbox', { name: 'Keep the memory too' })).toBeDisabled()
  await page.keyboard.press('Escape')

  await page.goto('/a/proxmox/hosts')
  await expect(page.getByText('Slot 01:00. cloud has it')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Open machine' }).click()
  await page.getByRole('tab', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Take card away' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Take card away' }).click()
  await expect(page.getByText('cloud no longer has the card')).toBeVisible()
  expect(host.machines.get('100')?.config.hostpci0).toBeUndefined()
})

test('somebody sits at a machine: its screen, its text console, and the way out', async ({
  as,
  empty,
}) => {
  host.add({ id: '103', name: 'shop', config: { name: 'shop', cores: 1, serial0: 'socket' } })
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/machine/103')
  await page.getByRole('tab', { name: 'Console' }).click()
  const screen = page.getByRole('application', { name: 'Console of shop' })
  await expect(screen).toBeFocused()
  const picture = () =>
    screen.evaluate((canvas: HTMLCanvasElement) => [
      ...(canvas.getContext('2d')?.getImageData(5, 5, 1, 1).data ?? []),
    ])
  await expect.poll(picture).toEqual([40, 120, 200, 255])
  await accessible(page)
  // Also a key that would do something here belongs to the machine.
  await page.keyboard.press('/')
  await expect.poll(picture).toEqual([90, 120, 200, 255])
  await expect(screen).toBeFocused()

  await page.keyboard.press('Control+Alt+Home')
  await expect(page.getByRole('button', { name: 'Screen', exact: true })).toBeFocused()
  const before = await picture()
  await page.getByRole('button', { name: 'Type text' }).click()
  const typing = page.getByRole('dialog', { name: 'Type text' })
  await typing.getByLabel('Text', { exact: true }).fill('für')
  await expect(typing.getByText('This keyboard has no key for ü')).toBeVisible()
  await expect(typing.getByRole('button', { name: 'Type', exact: true })).toBeDisabled()
  await typing.getByRole('combobox', { name: 'Keyboard of the machine' }).click()
  await page.getByRole('option', { name: 'German (Switzerland)' }).click()
  await accessible(page)
  await typing.getByRole('button', { name: 'Type', exact: true }).click()
  await expect(screen).toBeFocused()
  await expect.poll(picture).not.toEqual(before)

  await page.getByRole('button', { name: 'Text', exact: true }).click()
  const text = page.getByRole('textbox', { name: 'Console of shop' })
  await expect(text).toBeFocused()
  const rows = page.locator('.xterm-rows')
  await expect(rows).toContainText('shop login:')
  await page.keyboard.type('size')
  await page.keyboard.press('Enter')
  // As large as the window allows, not the 80 x 24 it begins with.
  await expect(rows).toContainText(/(?!80 x 24)\d{2,3} x \d{2}/)
  await accessible(page)
  await page.keyboard.type('exit')
  await page.keyboard.press('Enter')
  await expect(page.getByText('The console was closed.')).toBeVisible()
  await page.getByRole('button', { name: 'Connect again' }).click()
  await expect(rows).toContainText('shop login:')
})

test('the arrow keys pass by the console, and one that is off says so', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/machine/100')
  await page.getByRole('tab', { name: 'Overview' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('application')).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Console' })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Snapshots' })).toBeFocused()

  await page.goto('/a/proxmox/machine/102')
  await page.getByRole('tab', { name: 'Console' }).click()
  await expect(page.getByText('This machine is off')).toBeVisible()
  await accessible(page)
  // The key of the tests may not do that.
  await page.goto('/a/proxmox/hosts')
  await page.getByRole('tab', { name: 'Command line' }).click()
  await expect(page.getByText('Its key lacks the right Sys.Console for this.')).toBeVisible()
  await accessible(page)
})

test('a new machine begins with a system that the host downloads', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/new')
  await expect(title(page)).toHaveText('New machine')
  await page.getByRole('button', { name: 'Download another one' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add a ready system' })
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

test('the wizard leads to the guide, and shows a host that is there already', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  const page = await as(marco)
  /** As somebody who has come to the last question. */
  const comeToHosts = async () => {
    await page.goto('/')
    await page.evaluate(async () => {
      const session = (await (await fetch('/api/session')).json()) as { me: { id: string } }
      const state = JSON.stringify({ mode: 'first', reached: 4, who: session.me.id })
      sessionStorage.setItem('let-there-be.setup', state)
    })
    await page.goto('/')
  }
  await comeToHosts()
  await expect(title(page)).toHaveText('Where should your apps run?')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(title(page)).toHaveText('What may Let There Be do on your Proxmox?')

  // Installed from the host itself, it is connected before anybody has an account.
  await connected(marco)
  await comeToHosts()
  await expect(title(page)).toHaveText('Your host is connected')
  await expect(page.getByRole('region', { name: 'let-there-be-test' })).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Looks good' }).click()
  await expect(page).toHaveURL('/')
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

test('everything else of a host is found, made, changed and deleted', async ({ as, empty }) => {
  host.mayAll = true
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/admin')
  await expect(title(page)).toHaveText('Administration')
  await accessible(page)
  await page.getByRole('searchbox', { name: 'Search for settings' }).fill('backup')
  await page.getByRole('link', { name: 'Backup jobs' }).click()
  await expect(title(page)).toHaveText('Backup jobs')

  await page.getByRole('main').getByRole('button', { name: 'Add' }).first().click()
  const form = page.getByRole('dialog', { name: 'Add: backup job' })
  // It says where backups go before it lets anybody go on.
  await expect(form.getByRole('button', { name: 'Add', exact: true })).toBeDisabled()
  await form.getByRole('combobox', { name: 'Schedule' }).click()
  await page.getByRole('option', { name: 'Every week' }).click()
  await form.getByRole('combobox', { name: 'Hour' }).click()
  await page.getByRole('option', { name: '03' }).click()
  await form.getByRole('combobox', { name: 'Storage' }).click()
  await expect(page.getByRole('option', { name: 'local-lvm' })).toBeHidden()
  await page.getByRole('option', { name: 'local' }).click()
  await form.getByRole('checkbox', { name: 'media' }).click()
  await accessible(page)
  await form.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText('Added: backup job')).toBeVisible()
  const row = page.getByRole('row', { name: /Every week, Saturday, 03:00/ })
  await expect(row).toBeVisible()
  await expect(form).toBeHidden()

  await row.getByRole('link').click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Note' }).fill('Weekly')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('cell', { name: 'Weekly', exact: true })).toBeVisible()
  await row.getByRole('button', { name: /^Actions/ }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Nothing here yet')).toBeVisible()
})

test('a new key is shown once', async ({ as, empty }) => {
  host.mayAll = true
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/admin/users')
  await page.getByRole('link', { name: 'root@pam' }).click()
  await expect(title(page)).toHaveText('root@pam')
  await page.getByRole('main').getByRole('button', { name: 'Add' }).first().click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('backup')
  await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
  const told = page.getByRole('dialog', { name: 'Copy this key now' })
  await expect(told.getByRole('textbox', { name: 'Key' })).toHaveValue(/^root@pam!backup=/)
  await told.getByRole('button', { name: 'I have it' }).click()
  await expect(page.getByRole('cell', { name: 'backup', exact: true })).toBeVisible()
  await expect(page.getByText('11111111-1111')).toBeHidden()
})

test('an empty disk becomes storage only after its name is typed', async ({ as, empty }) => {
  host.mayAll = true
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/admin/pools-zfs')
  await page.getByRole('main').getByRole('button', { name: 'Add' }).first().click()
  const form = page.getByRole('dialog', { name: 'Add: ZFS pool' })
  await form.getByRole('textbox', { name: 'Name' }).fill('tank')
  // The one that the system is on is not offered.
  await expect(form.getByRole('checkbox')).toHaveCount(2)
  for (const disk of ['/dev/sdb', '/dev/sdc']) {
    await form.getByRole('checkbox', { name: disk }).click()
  }
  await form.getByRole('combobox', { name: 'Protection' }).click()
  await page.getByRole('option', { name: 'Mirror', exact: true }).click()
  await form.getByRole('button', { name: 'Add', exact: true }).click()
  const question = page.getByRole('dialog', { name: 'Set up tank?' })
  await expect(question).toContainText('/dev/sdb,/dev/sdc')
  await expect(question.getByRole('button', { name: 'Add' })).toBeDisabled()
  await question.getByRole('textbox').fill('tank')
  await question.getByRole('button', { name: 'Add' }).click()
  await expect(page.getByRole('row', { name: /tank/ })).toBeVisible()
  await page.goto('/a/proxmox/admin/disks/dev/sdb')
  await expect(page.getByRole('dialog', { name: '/dev/sdb' })).toContainText('ZFS')
})

test('the network of a host changes only when somebody applies it', async ({ as, empty }) => {
  host.mayAll = true
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/admin/network')
  await page.getByRole('main').getByRole('button', { name: 'Add' }).first().click()
  const form = page.getByRole('dialog', { name: 'Add: network interface' })
  await form.getByRole('textbox', { name: 'Interface' }).fill('vmbr1')
  await form.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText('Not in use yet')).toBeVisible()
  await page.getByRole('button', { name: 'Apply' }).click()
  const question = page.getByRole('dialog', { name: 'Change the network of let-there-be-test?' })
  await question.getByRole('textbox').fill('let-there-be-test')
  await question.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText('The changes are in use')).toBeVisible()
  await expect(page.getByText('Not in use yet')).toBeHidden()
  await expect(page.getByRole('link', { name: 'vmbr1' })).toBeVisible()
})

test('with the usual key everything can be looked at, and nothing is offered', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/admin/storages')
  await expect(page.getByText('You can look at this, but not change it')).toBeVisible()
  await expect(page.getByRole('row', { name: /local-lvm/ })).toBeVisible()
  await expect(page.getByRole('main').getByRole('button', { name: 'Add' })).toHaveCount(0)
  await accessible(page)
})

test('a machine gets a firewall with rules of its own', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox')
  await page.getByRole('link', { name: 'cloud' }).first().click()
  await page.getByRole('tab', { name: 'Firewall' }).click()
  const own = page.getByRole('switch', { name: 'Firewall of this machine' })
  await expect(own).not.toBeChecked()

  await page.getByRole('button', { name: 'Add rule' }).click()
  const sheet = page.getByRole('dialog', { name: 'Add: rule' })
  await sheet.getByRole('textbox', { name: 'From' }).fill('192.168.1.0/24')
  await accessible(page)
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  const rules = page.getByRole('table', { name: 'Rules' })
  await expect(rules.getByRole('cell', { name: '192.168.1.0/24' })).toBeVisible()

  await own.click()
  const question = page.getByRole('dialog', { name: /^Turn on the firewall of cloud/ })
  await question.getByRole('button', { name: 'Turn on' }).click()
  await expect(own).toBeChecked()
  // On for the machine is not enough, and the page says so.
  await expect(page.getByText('The rules do not count yet')).toBeVisible()

  await page.getByRole('button', { name: 'Add address set' }).click()
  const set = page.getByRole('dialog', { name: 'Add: address set' })
  await set.getByRole('textbox', { name: 'Name' }).fill('friends')
  await set.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: 'friends', exact: true }).click()
  await page.getByRole('button', { name: 'Add address', exact: true }).click()
  const address = page.getByRole('dialog', { name: 'Add: address' })
  await address.getByRole('textbox', { name: 'Address' }).fill('192.168.1.20')
  await address.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('table', { name: 'Addresses' })).toContainText('192.168.1.20')
  await page.getByRole('button', { name: 'Address sets' }).click()
  await expect(page.getByRole('table', { name: 'Address sets' })).toContainText('friends')

  // The first cell opens the rule, by keyboard too.
  await rules.getByRole('button').first().press('Enter')
  const change = page.getByRole('dialog').getByRole('textbox', { name: 'Note' })
  await change.fill('Only from home')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(rules).toContainText('Only from home')
  await rules.getByRole('button', { name: /^Actions for/ }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(rules).toBeHidden()
  await accessible(page)

  await page.goto('/a/proxmox/hosts')
  await page.getByRole('tab', { name: 'Log' }).click()
  await expect(page.getByText(/systemd/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Firewall' }).click()
  await expect(page.getByText(/DROP: IN=fwbr100i0/).first()).toBeVisible()
  await accessible(page)
})

test('a file goes from the browser to the host, and can be stopped on its way', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/hosts')
  await page.getByRole('tab', { name: 'Images' }).click()
  const choose = async (name: string, buffer: Buffer) => {
    await page.getByRole('button', { name: 'Add image' }).click()
    await page.getByRole('menuitem', { name: 'Installer' }).click()
    const sheet = page.getByRole('dialog', { name: 'Add an installer' })
    await sheet
      .getByLabel('Choose file')
      .last()
      .setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
    return sheet
  }
  const wrong = await choose('notes.txt', Buffer.from('x'))
  await expect(wrong.getByRole('alert')).toHaveText('Choose a file that ends in .iso.')
  await accessible(page)
  await page.keyboard.press('Escape')

  await choose('my system.iso', Buffer.alloc(300_000, 1))
  await expect(page.getByRole('cell', { name: 'my-system.iso', exact: true })).toBeVisible()
  await choose('my system.iso', Buffer.alloc(300_000, 1))
  await expect(page.getByText(/^The host already has a file with this name/).first()).toBeVisible()

  // A slow line, so that there is something to see and to stop.
  const line = await page.context().newCDPSession(page)
  await line.send('Network.enable')
  await line.send('Network.emulateNetworkConditions', {
    ...{ offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: 400_000 },
  })
  await choose('large.iso', Buffer.alloc(8_000_000, 1))
  const bar = page.getByRole('progressbar', { name: 'large.iso' })
  await expect(bar).toHaveAttribute('aria-valuetext', /MB of 8 MB/)
  await accessible(page)
  // It goes on while somebody looks at something else.
  await page.getByRole('tab', { name: 'Overview' }).click()
  await page.getByRole('tab', { name: 'Images' }).click()
  await page.getByRole('button', { name: 'Stop sending large.iso' }).click()
  await expect(bar).toBeHidden()
  await expect(page.getByRole('cell', { name: 'my-system.iso', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'large.iso' })).toBeHidden()
})

test('a host without a subscription gets its updates with one click', async ({ as, empty }) => {
  host.mayAll = true
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/admin/updates')
  await expect(page.getByText('This host gets no Proxmox updates')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Use the source for everybody' }).click()
  await expect(page.getByText('This host gets no Proxmox updates')).toBeHidden()
  const source = (name: RegExp) => page.getByRole('main').getByRole('switch', { name })
  await expect(source(/^Proxmox, for everybody/)).toBeChecked()
  await expect(source(/^Proxmox, with a subscription/)).not.toBeChecked()
  await page.getByRole('button', { name: 'Add source' }).click()
  await page.getByRole('menuitem', { name: 'Proxmox, test versions' }).click()
  await expect(source(/^Proxmox, test versions/)).toBeChecked()
  await source(/^Proxmox, test versions/).click()
  await expect(source(/^Proxmox, test versions/)).not.toBeChecked()
})

test('a host gets a certificate of its own, and gives it back', async ({ as, empty }) => {
  host.mayAll = true
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/admin/certificates')
  await page.getByRole('button', { name: 'Use your own certificate' }).click()
  const sheet = page.getByRole('dialog', { name: 'Use your own certificate' })
  const use = sheet.getByRole('button', { name: 'Use certificate' })
  await sheet.getByRole('textbox', { name: 'Certificate' }).fill('something else')
  await expect(sheet.getByText('It begins with "-----BEGIN CERTIFICATE-----".')).toBeVisible()
  await expect(use).toBeDisabled()
  const { cert, key } = await makeCertificate('proxmox.example.com')
  await sheet.getByRole('textbox', { name: 'Certificate' }).fill(cert)
  await sheet.getByRole('textbox', { name: 'Private key' }).fill(key)
  await accessible(page)
  await use.click()
  await expect(sheet).toBeHidden()
  const row = page.getByRole('cell', { name: 'pveproxy-ssl.pem', exact: true })
  await expect(row).toBeVisible()
  await page.getByRole('button', { name: 'Remove your own certificate' }).click()
  const question = page.getByRole('dialog', { name: 'Go back to the certificate of Proxmox?' })
  await question.getByRole('button', { name: 'Remove your own certificate' }).click()
  await expect(row).toBeHidden()
})

test('a host is restarted only after its name is typed', async ({ as, empty }) => {
  host.mayAll = true
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/hosts')
  await page.getByRole('button', { name: 'Actions for let-there-be-test' }).click()
  await page.getByRole('menuitem', { name: 'Restart host' }).click()
  const question = page.getByRole('dialog', { name: 'Restart let-there-be-test?' })
  await expect(question).toContainText('Its 2 running machines stop meanwhile.')
  await question.getByRole('textbox').fill('let-there-be-test')
  await question.getByRole('button', { name: 'Restart host' }).click()
  await expect(page.getByText('let-there-be-test is restarting')).toBeVisible()
})

test('several machines are started, shut down and backed up together', async ({ as, empty }) => {
  host.add({ id: '103', name: 'old-files', status: 'stopped' })
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox')
  const table = page.getByRole('table', { name: 'Machines' })
  const pick = (name: string) => table.getByRole('checkbox', { name: new RegExp(name) }).click()
  const main = page.getByRole('main')
  await pick('old-server')
  await pick('old-files')
  await accessible(page)
  // They are off already.
  await expect(main.getByRole('button', { name: 'Shut down' })).toBeDisabled()
  await main.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByText('2 machines started')).toBeVisible()
  expect(host.machines.get('103')?.status).toBe('running')
  await expect(main.getByRole('button', { name: 'New machine' })).toBeVisible()

  await pick('old-server')
  await pick('cloud')
  await main.getByRole('button', { name: 'Shut down' }).click()
  const question = page.getByRole('dialog', { name: 'Shut down 2 machines?' })
  await expect(question).toContainText('cloud, old-server')
  await accessible(page)
  await question.getByRole('button', { name: 'Shut down' }).click()
  await expect(page.getByText('2 machines shut down')).toBeVisible()
  expect(host.machines.get('100')?.status).toBe('stopped')
  expect(host.machines.get('103')?.status).toBe('running')

  await pick('media')
  await main.getByRole('button', { name: 'Back up now' }).click()
  await expect(page.getByText('1 machine backed up')).toBeVisible()
})

test('a machine says from inside what runs there and how full it is', async ({ as, empty }) => {
  host.add({ id: '104', name: 'talker', talks: true, config: { name: 'talker', agent: '1' } })
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/machine/104')
  await expect(page.getByText('Debian GNU/Linux 13 (trixie)')).toBeVisible()
  await expect(page.getByRole('meter', { name: '/', exact: true })).toBeVisible()
  await expect(page.getByRole('meter', { name: '/boot/efi' })).toBeVisible()
  await accessible(page)
})

test('a backup job runs and a test message goes out as soon as somebody wants it', async ({
  as,
  empty,
}) => {
  host.mayAll = true
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  const { token, secret } = host.credentials
  const made = await fetch(new URL('/api2/json/cluster/backup', host.address), {
    method: 'POST',
    headers: {
      authorization: `PVEAPIToken=${token}=${secret}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      schedule: 'sun 03:00',
      storage: 'local',
      vmid: '100',
      comment: 'Weekly',
    }),
  })
  expect(made.status).toBe(200)
  const now = async (page: Page, what: string) => {
    await page
      .getByRole('button', { name: /^Actions for/ })
      .first()
      .click()
    await page.getByRole('menuitem', { name: what }).click()
  }
  await page.goto('/a/proxmox/admin/backup-jobs')
  await now(page, 'Back up now')
  await expect(page.getByText(/^Backup finished: /)).toBeVisible()
  await page.goto('/a/proxmox/admin/local-mail')
  await now(page, 'Send a test message')
  await expect(page.getByText('Test message sent: mail-to-root')).toBeVisible()
  await accessible(page)
  await page.goto('/a/proxmox/machine/100')
  await page.getByRole('tab', { name: 'Backups' }).click()
  await expect(page.getByRole('table', { name: 'Backups' }).getByRole('row')).toHaveCount(2)
})

test('a storage is made of what the host finds, and still can be typed', async ({ as, empty }) => {
  host.mayAll = true
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/proxmox/admin/storages')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  const sheet = page.getByRole('dialog')
  const kind = async (name: string) => {
    await sheet.getByRole('combobox', { name: 'Type' }).click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  await kind('NFS')
  const search = sheet.getByRole('button', { name: 'Search' })
  await expect(search).toBeDisabled()
  await sheet.getByRole('textbox', { name: 'Server', exact: true }).fill('172.30.77.9')
  await search.click()
  await expect(sheet.getByText(/^Nobody answers there/)).toBeVisible()
  await accessible(page)
  await sheet.getByRole('textbox', { name: 'Server', exact: true }).fill('172.30.77.10')
  await expect(sheet.getByText(/^Nobody answers there/)).toBeHidden()
  await search.click()
  await sheet.getByRole('radio', { name: '/srv/tests-films' }).click()
  await accessible(page)
  await sheet.getByRole('textbox', { name: 'Name' }).fill('films')
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('row', { name: /films/ })).toContainText('NFS')
})

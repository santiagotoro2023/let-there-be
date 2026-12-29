import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const title = (page: Page) => page.getByRole('heading', { level: 1 })
async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
}

for (const path of ['/a/proxmox', '/a/proxmox/vm/102', '/lab/hosts', '/lab/map']) {
  test(`${path} has no accessibility violations`, async ({ page }) => {
    await page.goto(path)
    await expect(title(page)).toBeVisible()
    await accessible(page)
  })
}

test('shuts a machine down after a question and starts it at once', async ({ page }) => {
  await page.goto('/a/proxmox/vm/104')
  const stage = page.getByRole('main')
  await stage.getByRole('button', { name: 'Shut down' }).click()
  const dialog = page.getByRole('dialog', { name: 'Shut down build-01?' })
  await dialog.getByRole('button', { name: 'Shut down' }).click()
  await expect(page.getByText('build-01 shut down')).toBeVisible()
  await stage.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByText('build-01 started')).toBeVisible()
  await expect(stage.getByRole('button', { name: 'Shut down' })).toBeEnabled()
})

test('the machine this app runs on asks for its name', async ({ page }) => {
  await page.goto('/a/proxmox/vm/100')
  await page.getByRole('button', { name: 'Actions for let-there-be' }).click()
  await page.getByRole('menuitem', { name: 'Stop' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('you can only start it again in Proxmox')).toBeVisible()
  const stop = dialog.getByRole('button', { name: 'Stop' })
  await expect(stop).toBeDisabled()
  await dialog.getByLabel('Type let-there-be to confirm').fill('let-there-be')
  await expect(stop).toBeEnabled()
  await accessible(page)
})

test('takes a snapshot, changes hardware and opens every tab', async ({ page }) => {
  await page.goto('/a/proxmox/vm/104')
  for (const tab of ['Backups', 'Console', 'Hardware', 'Snapshots']) {
    await page.getByRole('tab', { name: tab }).click()
    await accessible(page)
  }
  await page.getByRole('button', { name: 'Take snapshot' }).click()
  await expect(page.getByText('Snapshot of build-01 taken')).toBeVisible()
  await page.getByRole('tab', { name: 'Hardware' }).click()
  await page.getByRole('button', { name: 'Change', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Processor cores').fill('6')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('6 cores')).toBeVisible()
  await expect(page.getByText('It applies after a restart.')).toBeVisible()
})

test('the map says what stops with a machine', async ({ page }) => {
  await page.goto('/lab/map')
  await page.getByRole('button', { name: 'dns', exact: true }).last().click()
  await expect(
    page.getByText('If dns stops, these stop too: dns.example.ch and AdGuard Home.'),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Open dns' }).click()
  await expect(title(page)).toHaveText('dns')
})

test('a host is added with one line', async ({ page }) => {
  await page.clock.install()
  await page.goto('/lab/hosts')
  await page.getByRole('main').getByRole('button', { name: 'Add host' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByText('Waiting for the host to answer')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Add host' })).toBeDisabled()
  await page.clock.runFor(7000)
  await expect(sheet.getByText('pve3 answered.')).toBeVisible()
})

test('settings of an app: rename shows in the sidebar, disconnecting asks and can be undone', async ({
  page,
}) => {
  await page.goto('/a/jellyfin/settings')
  await accessible(page)
  for (const tab of ['Access', 'Behaviour', 'What it can do', 'Look']) {
    await page.getByRole('tab', { name: tab }).click()
    await accessible(page)
  }
  const rail = page.getByRole('navigation', { name: 'Main navigation' })
  await page.getByLabel('Name').fill('Films')
  await expect(rail.getByRole('link', { name: 'Films' })).toBeVisible()
  await page.getByRole('tab', { name: 'Connection' }).click()
  await page.getByRole('button', { name: 'Disconnect Films' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Type Films to confirm').fill('Films')
  await dialog.getByRole('button', { name: 'Disconnect Films' }).click()
  await expect(rail.getByRole('link', { name: 'Films' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(rail.getByRole('link', { name: 'Films' })).toBeVisible()
})

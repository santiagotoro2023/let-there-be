import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const title = (page: Page) => page.getByRole('heading', { level: 1 })
async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
}

test('search and filters narrow the catalogue, an empty result says what to do', async ({
  page,
}) => {
  await page.goto('/add')
  await accessible(page)
  await page.getByRole('searchbox', { name: 'Search for apps' }).fill('advertising')
  await expect(page.getByRole('main').getByRole('link', { name: 'AdGuard Home' })).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: 'Navidrome' })).toBeHidden()
  await page.getByRole('button', { name: 'Full pages' }).click()
  await expect(page.getByText('Nothing matches these filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('main').getByRole('link', { name: 'Navidrome' })).toBeVisible()
})

test('installs with two clicks, the app stands in the sidebar at once', async ({ page }) => {
  await page.clock.install()
  await page.goto('/add/vaultwarden')
  await accessible(page)
  await page.getByRole('button', { name: 'Install', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Install Vaultwarden' })
  await accessible(page)
  await sheet.getByRole('button', { name: 'Install', exact: true }).click()
  await expect(title(page)).toHaveText('Installing Vaultwarden')
  await expect(page.getByRole('link', { name: 'Installing Vaultwarden' })).toBeVisible()
  await accessible(page)
  await page.clock.runFor(30_000)
  await expect(title(page)).toHaveText('Vaultwarden is ready.')
  await page.getByRole('link', { name: 'Open Vaultwarden' }).click()
  await expect(title(page)).toHaveText('Vaultwarden')
})

test('an address that is taken is refused in the field', async ({ page }) => {
  await page.goto('/add/vaultwarden')
  await page.getByRole('button', { name: 'Install', exact: true }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Address').fill('photos.example.ch')
  await expect(sheet.getByText('This address belongs to Immich.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Install', exact: true })).toBeDisabled()
})

test('a failed installation says where, opens the log and offers two ways on', async ({ page }) => {
  await page.clock.install()
  await page.goto('/add/nextcloud')
  await page.getByRole('button', { name: 'Install', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Install', exact: true }).click()
  await expect(title(page)).toHaveText('Installing Nextcloud')
  await page.clock.runFor(30_000)
  await expect(title(page)).toHaveText('Nextcloud could not be installed.')
  await expect(page.getByText('health check')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Change settings' })).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(title(page)).toHaveText('Installing Nextcloud')
})

test('connects any web app by its address', async ({ page }) => {
  await page.goto('/add')
  await page.getByRole('button', { name: 'Any web app' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Address').fill('nas.invalid')
  await sheet.getByRole('button', { name: 'Check address' }).click()
  await expect(sheet.getByText('nas.invalid does not answer.')).toBeVisible()
  await sheet.getByLabel('Address').fill('10.0.0.30:9000')
  await page.keyboard.press('Enter')
  await sheet.getByRole('switch', { name: 'Trust this certificate' }).click()
  await sheet.getByLabel('API key').fill('sample')
  await sheet.getByRole('button', { name: 'Test connection' }).click()
  await sheet.getByLabel('Name').fill('Printer')
  await accessible(page)
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(title(page)).toHaveText('Printer')
})

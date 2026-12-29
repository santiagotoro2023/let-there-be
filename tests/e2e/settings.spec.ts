import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const title = (page: Page) => page.getByRole('heading', { level: 1 })
async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
}

test('appearance changes at once, marks what changed and goes back', async ({ page }) => {
  await page.goto('/settings/appearance')
  await accessible(page)
  const root = page.locator('html')
  await page.getByRole('button', { name: 'Plain' }).click()
  await expect(root).toHaveAttribute('data-density', 'compact')
  await page.getByRole('button', { name: 'Reset Density to default' }).click()
  await expect(root).toHaveAttribute('data-density', 'default')
  await expect(page.getByRole('button', { name: 'Reset Density to default' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to default' }).click()
  await expect(page.getByRole('button', { name: 'Statue' }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: 'Reset Accent to default' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Reset Accent to default' })).toBeVisible()
  await page.getByRole('button', { name: 'Deutsch' }).click()
  await expect(title(page)).toHaveText('Darstellung')
})

for (const page_ of ['users', 'users/anna', 'users/marco', 'roles', 'networks', 'about']) {
  test(`${page_} has no accessibility violations`, async ({ page }) => {
    await page.goto(`/settings/${page_}`)
    await expect(title(page)).toBeVisible()
    await accessible(page)
  })
}

test('invites somebody with a link', async ({ page }) => {
  await page.goto('/settings/users')
  await page.getByRole('button', { name: 'Invite person' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('button', { name: 'Create link' })).toBeDisabled()
  await sheet.getByLabel('Name').fill('Eva')
  await sheet.getByRole('radio', { name: 'Guest' }).click()
  await accessible(page)
  await sheet.getByRole('button', { name: 'Create link' }).click()
  await expect(sheet.getByLabel('Link for Eva')).toBeVisible()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('row', { name: /Eva/ })).toContainText('Invited')
})

test('deleting asks for the name and can be undone', async ({ page }) => {
  await page.goto('/settings/users/nina')
  await page.getByRole('button', { name: 'Actions for Nina' }).click()
  await page.getByRole('menuitem', { name: 'Delete Nina' }).click()
  const dialog = page.getByRole('dialog')
  const confirm = dialog.getByRole('button', { name: 'Delete Nina' })
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel('Type Nina to confirm').fill('Nina')
  await confirm.click()
  await expect(title(page)).toHaveText('Users')
  await expect(page.getByRole('row', { name: /Nina/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('row', { name: /Nina/ })).toHaveCount(1)
})

test('viewing as somebody shows only what they may see', async ({ page }) => {
  await page.goto('/settings/users/anna')
  await page.getByRole('button', { name: 'View as Anna' }).click()
  await expect(title(page)).toHaveText('Everything is running.')
  const rail = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(rail.getByRole('link', { name: 'Paperless-ngx' })).toBeVisible()
  await expect(rail.getByRole('link', { name: 'Proxmox' })).toHaveCount(0)
  await expect(rail.getByRole('link', { name: 'Add app' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Viewing as Anna. Stop' }).click()
  await expect(rail.getByRole('link', { name: 'Proxmox' })).toBeVisible()
})

test('the internet stays closed while somebody has no second factor', async ({ page }) => {
  await page.goto('/settings/networks')
  await page.getByRole('switch', { name: 'Sign-in from the internet' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Anna and Nina have no second factor.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Allow sign-in' })).toBeDisabled()
  await accessible(page)
})

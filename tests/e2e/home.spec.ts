import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

async function open(page: Page, scenario: 'well' | 'problems' | 'first') {
  await page.addInitScript((name) => {
    sessionStorage.setItem('let-there-be.sample', name)
  }, scenario)
  await page.goto('/')
}
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const widgets = (page: Page) => page.getByRole('list', { name: 'Widgets' }).getByRole('heading')

for (const [scenario, words] of [
  ['well', 'Everything is running.'],
  ['problems', '2 services need attention.'],
  ['first', 'Home'],
] as const) {
  test(`${scenario}: the title says it, nothing violates accessibility`, async ({ page }) => {
    await open(page, scenario)
    await expect(title(page)).toHaveText(words)
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
  })
}

test('customising: cancel changes nothing, done stays, undo brings it back', async ({ page }) => {
  await open(page, 'well')
  const before = ['Favourite apps', 'Server load', 'Running now', 'Recent activity']
  await expect(widgets(page)).toHaveText(before)
  const removeLoad = async () => {
    await page.getByRole('button', { name: 'Customise' }).click()
    await page.getByRole('button', { name: 'Actions for Server load' }).click()
    await page.getByRole('menuitem', { name: 'Remove' }).click()
  }

  await removeLoad()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(widgets(page)).toHaveText(before)

  await removeLoad()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(widgets(page)).toHaveText(before.filter((name) => name !== 'Server load'))
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(widgets(page)).toHaveText(before)
})

test('"Needs attention" cannot be removed while something is wrong', async ({ page }) => {
  await open(page, 'problems')
  await page.getByRole('button', { name: 'Customise' }).click()
  await page.getByRole('button', { name: 'Actions for Needs attention' }).click()
  await expect(page.getByRole('menuitem', { name: 'Stays as long as' })).toBeDisabled()
})

test('g and a letter open an app, an unknown address keeps the frame', async ({ page }) => {
  await open(page, 'well')
  await expect(title(page)).toHaveText('Everything is running.')
  await page.keyboard.press('g')
  await page.keyboard.press('e')
  await expect(title(page)).toHaveText('Jellyfin')
  await page.goto('/nothing/here')
  await expect(page.getByText('This page does not exist.')).toBeVisible()
  await page.getByRole('link', { name: 'Go to Home' }).click()
  await expect(title(page)).toHaveText('Everything is running.')
})

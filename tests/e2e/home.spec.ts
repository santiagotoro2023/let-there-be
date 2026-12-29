import { connect } from '../house.ts'
import { accessible, expect, test, title, type Page } from './test.ts'

const widgets = (page: Page) => page.getByRole('list', { name: 'Widgets' }).getByRole('heading')

test('the first day: one thing to do, and it leads to the catalogue', async ({ as, empty }) => {
  const page = await as(await empty.setUp())
  await page.goto('/')
  await expect(title(page)).toHaveText('Home')
  await expect(page.getByText('Connect what already runs in your network.')).toBeVisible()
  await accessible(page)
  await page.getByRole('main').getByRole('link', { name: 'Connect an app' }).click()
  await expect(page).toHaveURL(/\/add$/)
  await expect(page.getByRole('tab', { name: 'Add app' })).toHaveAttribute('aria-selected', 'true')
})

test('an app that stops answering is on Home until it is back', async ({
  as,
  empty,
  neighbour,
}) => {
  test.setTimeout(60_000)
  const marco = await empty.setUp()
  const id = await connect(marco, { name: 'Films', address: neighbour.at('films') })
  const page = await as(marco)
  await page.goto('/')
  await expect(title(page)).toHaveText('Everything is running.')
  await expect(page.getByRole('main').getByText('Running', { exact: true })).toBeVisible()

  neighbour.let('films', { down: true })
  // New settings make it ask at once. Otherwise this would take minutes.
  await marco.client.patch(`/apps/${id}`, { settings: { minutes: 1 } })
  await expect(title(page)).toHaveText('1 service needs attention.', { timeout: 30_000 })
  await expect(page.getByText('Films does not answer.')).toBeVisible()
  await accessible(page)

  await page.getByRole('button', { name: 'Customise' }).click()
  await page.getByRole('button', { name: 'Actions for Needs attention' }).click()
  await expect(page.getByRole('menuitem', { name: 'Stays as long as' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('link', { name: 'Alerts, 1' }).click()
  await accessible(page)
  await page.getByRole('button', { name: 'Actions for Films does not answer.' }).click()
  await page.getByRole('menuitem', { name: '1 day' }).click()
  await expect(page.getByText(/Muted until/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Alerts', exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Unmute' }).click()
  await expect(page.getByText(/Muted until/)).toBeHidden()

  neighbour.let('films')
  await marco.client.patch(`/apps/${id}`, { settings: { minutes: 5 } })
  await expect(page.getByText('Nothing needs attention.')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('tab', { name: 'Resolved' }).click()
  await expect(page.getByText('Films did not answer.')).toBeVisible()
  await page.getByRole('link', { name: 'Home', exact: true }).last().click()
  await expect(title(page)).toHaveText('Everything is running.')
})

test('has no accessibility violations while all is well', async ({ page }) => {
  await page.goto('/')
  await expect(title(page)).toHaveText('Everything is running.')
  await accessible(page)
})

test('customising: cancel changes nothing, done stays, undo brings it back', async ({ page }) => {
  await page.goto('/')
  const before = ['Favourite apps', 'Running now', 'Recent activity']
  await expect(widgets(page)).toHaveText(before)
  const removeOne = async () => {
    await page.getByRole('button', { name: 'Customise' }).click()
    await page.getByRole('button', { name: 'Actions for Running now' }).click()
    await page.getByRole('menuitem', { name: 'Remove' }).click()
  }

  await removeOne()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(widgets(page)).toHaveText(before)

  await removeOne()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(widgets(page)).toHaveText(before.filter((name) => name !== 'Running now'))
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(widgets(page)).toHaveText(before)
})

test('g and a letter open an app, an unknown address keeps the frame', async ({ page }) => {
  await page.goto('/')
  await expect(title(page)).toHaveText('Everything is running.')
  await page.keyboard.press('g')
  await page.keyboard.press('e')
  await expect(title(page)).toHaveText('Jellyfin')
  await page.goto('/nothing/here')
  await expect(page.getByText('This page does not exist.')).toBeVisible()
  await page.getByRole('link', { name: 'Go to Home' }).click()
  await expect(title(page)).toHaveText('Everything is running.')
})

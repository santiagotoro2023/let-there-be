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

  // This person does not want to hear about it. It is still listed.
  await page.getByRole('link', { name: 'My alerts' }).click()
  await page.getByRole('combobox', { name: 'Films' }).click()
  await page.getByRole('option', { name: 'Never' }).click()
  await expect(page.getByRole('link', { name: 'Alerts, 1' })).toHaveCount(0)
  await accessible(page)
  await page.goto('/alerts')
  await expect(page.getByText('The bell leaves it out')).toBeVisible()
  await page.getByRole('link', { name: 'My alerts' }).click()
  await page.getByRole('button', { name: 'Back to default' }).click()
  await expect(page.getByRole('link', { name: 'Alerts, 1' })).toBeVisible()
  await page.getByRole('switch', { name: 'Quiet hours' }).click()
  await expect(page.getByRole('combobox', { name: 'Quiet from' })).toHaveText('22:00')
  await page.getByRole('switch', { name: 'Quiet hours' }).click()
  await page.goto('/alerts')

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

test('a note and bookmarks are written, and only web addresses open', async ({ page }) => {
  await page.goto('/')
  const add = async (widget: string) => {
    await page.getByRole('button', { name: 'Add widget' }).click()
    await page.getByRole('menuitem', { name: widget, exact: true }).click()
  }
  const sheet = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Customise' }).click()
  await add('Note')
  await sheet.getByLabel('Title').fill('Router')
  await sheet.getByLabel('Text').fill('Behind the shelf.\nRestart: hold for ten seconds.')
  await accessible(page, '[role=dialog]')
  await sheet.getByRole('button', { name: 'Save widget' }).click()

  await add('Bookmarks')
  await sheet.getByRole('button', { name: 'Add bookmark' }).click()
  await sheet.getByLabel('Name').fill('Manual')
  await sheet.getByLabel('Address').fill('javascript:alert(1)')
  await sheet.getByRole('button', { name: 'Save widget' }).click()
  await expect(sheet).toContainText('Enter an address that starts with https:// or http://.')
  await sheet.getByLabel('Address').fill('manual.example/start')
  await accessible(page, '[role=dialog]')
  await sheet.getByRole('button', { name: 'Save widget' }).click()
  await page.getByRole('button', { name: 'Done' }).click()

  await page.reload()
  await expect(page.getByText('Restart: hold for ten seconds.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Manual' })).toHaveAttribute(
    'href',
    'https://manual.example/start',
  )
  // A note is changed where it stands, without arranging the page.
  await page.getByRole('button', { name: 'Edit Router' }).click()
  await sheet.getByLabel('Text').fill('In the cellar.')
  await sheet.getByRole('button', { name: 'Save widget' }).click()
  await expect(page.getByText('In the cellar.')).toBeVisible()
})

test('Home has more pages, each with its own widgets', async ({ page }) => {
  await page.goto('/')
  const pages = async (entry: string) => {
    await page.getByRole('button', { name: 'Pages of Home' }).click()
    await page.getByRole('menuitem', { name: entry, exact: true }).click()
  }
  await pages('Add page')
  await page.getByRole('dialog').getByLabel('Name').fill('Media')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Media')
  // It begins with choosing what is on it.
  await page.getByRole('button', { name: 'Add widget' }).click()
  await page.getByRole('menuitem', { name: 'Favourite apps' }).click()
  await page.getByRole('button', { name: 'Actions for Favourite apps' }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  const sheet = page.getByRole('dialog')
  for (const app of ['Proxmox', 'NGINX', 'Paperless-ngx']) {
    await sheet.getByRole('checkbox', { name: app }).click()
  }
  await sheet.getByRole('button', { name: 'Save widget' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(widgets(page)).toHaveText(['Favourite apps'])
  // Coming back finds it as it was left, and not empty and being arranged.
  await page.getByRole('tab', { name: 'Home' }).click()
  await page.getByRole('tab', { name: 'Media' }).click()
  await expect(widgets(page)).toHaveText(['Favourite apps'])
  await expect(page.getByRole('button', { name: 'Customise' })).toBeVisible()
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'Jellyfin' })).toBeVisible()
  await expect(main.getByRole('link', { name: 'Proxmox' })).toHaveCount(0)
  await accessible(page)

  await page.reload()
  await expect(page.getByRole('tab', { name: 'Media' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: 'Home' }).click()
  await expect(page).toHaveURL('/')
  await expect(widgets(page)).toHaveText(['Favourite apps', 'Running now', 'Recent activity'])

  await page.getByRole('tab', { name: 'Media' }).click()
  await pages('Rename page')
  await page.getByRole('dialog').getByLabel('Name').fill('Films')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'Films' })).toBeVisible()
  await pages('Delete page')
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(page).toHaveURL('/')
})

test('quick actions are what somebody chooses', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Customise' }).click()
  await page.getByRole('button', { name: 'Add widget' }).click()
  await page.getByRole('menuitem', { name: 'Quick actions' }).click()
  await page.getByRole('button', { name: 'Actions for Quick actions' }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('checkbox', { name: 'Show shortcuts' }).click()
  await sheet.getByRole('button', { name: 'Save widget' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('main').getByRole('button', { name: 'Show shortcuts' }).click()
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
})

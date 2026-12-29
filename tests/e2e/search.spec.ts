import { readFile } from 'node:fs/promises'
import { accessible, expect, test, title, type Page } from './test.ts'

async function search(page: Page, words: string) {
  await expect(title(page)).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search' }).fill(words)
}

test('an app is one search away, and so are its settings', async ({ page }) => {
  await page.goto('/')
  await search(page, 'jelly')
  await expect(page.getByRole('option').first()).toContainText('Jellyfin')
  await accessible(page)
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Jellyfin')
  await search(page, 'jellyfin settings')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Settings of Jellyfin')
})

test('remembers the last places, and says when there is nothing', async ({ page }) => {
  await page.goto('/alerts')
  await page.getByRole('link', { name: 'Home', exact: true }).last().click()
  await search(page, '')
  await expect(page.getByRole('option').first()).toHaveText('Alerts')
  await page.getByRole('combobox', { name: 'Search' }).fill('xyzzy')
  await expect(page.getByText('Nothing found for "xyzzy".')).toBeVisible()
})

test('a guest finds only what they may see and reads nothing about servers', async ({
  as,
  family,
}) => {
  const page = await as(family.nina)
  await page.goto('/')
  await expect(page.getByText(/Running now|Add app/)).toHaveCount(0)
  for (const words of ['a', 'e', 'p', 's']) {
    await search(page, words)
    await expect(page.getByRole('option').first()).toBeVisible()
    await expect(
      page.getByRole('option', { name: /Proxmox|NGINX|Paperless|Add app|Users|: Settings/ }),
    ).toHaveCount(0)
    await page.keyboard.press('Escape')
  }
  await search(page, 'jelly')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Jellyfin')
  await expect(page.getByRole('link', { name: 'Open Jellyfin' })).toBeVisible()
  await accessible(page)
  await page.goto('/a/proxmox')
  await expect(page.getByText('This page does not exist.')).toBeVisible()
})

for (const path of ['/alerts', '/activity']) {
  test(`${path} has no accessibility violations`, async ({ page }) => {
    await page.goto(path)
    await expect(title(page)).toBeVisible()
    await accessible(page)
  })
}

test('the whole row of a table leads to its entry', async ({ page }) => {
  await page.goto('/settings/users')
  const cells = page.getByRole('row', { name: /Anna/ }).getByRole('cell')
  // The link of the row lies over the cell, so the cell itself never gets the click.
  await cells.nth(2).click({ force: true })
  await expect(title(page)).toHaveText('Anna')
})

test('activity shows what somebody did, finds it and saves it', async ({ page, family }, info) => {
  const name = `Choir ${info.testId.slice(-5)}`
  await family.marco.client.post('/groups', { name })
  await page.goto('/activity')
  await page.getByRole('textbox', { name: 'What' }).fill(name.toUpperCase())
  await expect(page.getByRole('row')).toHaveCount(2)
  await page.getByRole('row', { name: new RegExp(name) }).click()
  const sheet = page.getByRole('dialog', { name: 'Group added' })
  await expect(sheet.getByText('Home network, 127.0.0.1')).toBeVisible()
  await accessible(page)
  const address = page.url()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/activity')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save as CSV' }).click()
  const lines = (await readFile(await (await download).path(), 'utf8')).split('\r\n')
  expect(lines).toHaveLength(2)
  expect(lines[1]).toContain(`"Marco","Group added","${name}"`)

  await page.getByRole('combobox', { name: 'Result' }).click()
  await page.getByRole('option', { name: 'Failed' }).click()
  await expect(page.getByText('Choose "All" in one of the filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('row').nth(2)).toBeVisible()

  // Another day, the address alone leads to it.
  await page.goto(address)
  await expect(sheet).toBeVisible()
})

test('people see only what they did themselves', async ({ as, family }) => {
  const lea = await family.add(family.marco, 'Mia')
  const page = await as(lea)
  await page.goto('/activity')
  await expect(page.getByRole('row', { name: /Mia/ }).first()).toBeVisible()
  await expect(page.getByRole('row', { name: /Marco/ })).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Person' })).toHaveCount(0)
})

test('an admin sees the devices of somebody and signs one out', async ({ page, as, family }) => {
  const ada = await family.add(family.marco, 'Ada')
  const theirs = await as(ada)
  await theirs.goto('/')
  await page.goto(`/settings/users/${ada.id}`)
  await expect(page.getByRole('link', { name: /Invitation accepted/ })).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: /^Sign out / }).click()
  await expect(page.getByText('Signed in nowhere.')).toBeVisible()
  await theirs.reload()
  await expect(title(theirs)).toHaveText('Sign in')
})

test('the sidebar is arranged by dragging and by menu, and stays so', async ({ page }) => {
  await page.goto('/')
  const rail = page.getByRole('navigation', { name: 'Main navigation' })
  const names = () =>
    rail
      .locator('[data-tour="sidebar"] a')
      .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))
  await expect(rail.getByRole('link', { name: 'NGINX' })).toBeVisible()
  await rail.getByRole('link', { name: 'NGINX' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Move up' }).click()
  await expect.poll(async () => (await names()).slice(0, 3)).toEqual(['Home', 'NGINX', 'Proxmox'])

  const from = await rail.getByRole('link', { name: 'NGINX' }).boundingBox()
  const to = await rail.getByRole('link', { name: 'Paperless-ngx' }).boundingBox()
  if (!from || !to) throw new Error('The sidebar is missing.')
  await page.mouse.move(from.x + 20, from.y + 20)
  await page.mouse.down()
  await page.mouse.move(from.x + 20, from.y + 40, { steps: 4 })
  await page.mouse.move(to.x + 20, to.y + 24, { steps: 8 })
  await page.mouse.up()
  await expect
    .poll(async () => (await names()).slice(0, 4))
    .toEqual(['Home', 'Proxmox', 'Paperless-ngx', 'NGINX'])
  await expect(page).toHaveURL('/')
  await page.reload()
  await expect(rail.getByRole('link', { name: 'NGINX' })).toBeVisible()
  expect((await names()).slice(0, 4)).toEqual(['Home', 'Proxmox', 'Paperless-ngx', 'NGINX'])
})

test('favourites stand in the search before anybody types', async ({ page }) => {
  await page.goto('/')
  await search(page, 'networks')
  const field = page.getByRole('combobox', { name: 'Search' })
  await expect(page.getByRole('option').first()).toContainText('Networks and access')
  await page.keyboard.press('Control+d')
  await expect(page.getByRole('option').first()).toContainText('Favourite')
  await field.fill('')
  const favourites = page.getByRole('group', { name: 'Favourites' }).getByRole('option')
  await expect(favourites).toHaveCount(1)
  await accessible(page)

  await page.reload()
  await search(page, '')
  await favourites.first().click()
  await expect(title(page)).toHaveText('Networks and access')
  await search(page, 'networks')
  await page.getByRole('button', { name: 'Remove from favourites' }).click()
  await field.fill('')
  await expect(favourites).toHaveCount(0)
})

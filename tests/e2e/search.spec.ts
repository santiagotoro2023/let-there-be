import { readFile } from 'node:fs/promises'
import { accessible, expect, test, title, type Page } from './test.ts'

async function search(page: Page, words: string) {
  await expect(title(page)).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search' }).fill(words)
}

test('finds a document by what stands in it and opens it by keyboard', async ({ page }) => {
  await page.goto('/')
  await search(page, 'elternv')
  await expect(page.getByText('Searching Paperless-ngx')).toBeVisible()
  await expect(page.getByRole('option', { name: /Scan 2026-12-18/ })).toBeVisible()
  await accessible(page)
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Scan 2026-12-18')
})

test('the chosen line stays chosen while slower apps answer', async ({ page }) => {
  await page.goto('/')
  await search(page, 'ap')
  await page.keyboard.press('ArrowDown')
  const chosen = page.getByRole('option', { selected: true })
  const before = await chosen.textContent()
  await expect(page.getByRole('option', { name: /Mietvertrag/ })).toBeVisible()
  await expect(chosen).toHaveText(before ?? '')
})

test('an action still asks first', async ({ page }) => {
  await page.goto('/')
  await search(page, 'restart build')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Restart build-01?' })).toBeVisible()
})

test('the name of a machine leads to it, also when Enter comes before the answer', async ({
  page,
}) => {
  await page.goto('/')
  await search(page, 'build-01')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('build-01')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('the log of an app is one search away', async ({ page }) => {
  await page.goto('/')
  await search(page, 'jellyfin log')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('log', { name: 'Log' })).toBeVisible()
  await accessible(page)
  await page.getByRole('tab', { name: 'Overview' }).click()
  await expect(page).toHaveURL('/a/jellyfin')
})

test('remembers the last places, and says when there is nothing', async ({ page }) => {
  await page.goto('/alerts')
  await page.getByRole('link', { name: 'Home', exact: true }).last().click()
  await search(page, '')
  await expect(page.getByRole('option').first()).toHaveText('Alerts')
  await page.getByRole('combobox', { name: 'Search' }).fill('xyzzy')
  await expect(page.getByText('Nothing found for "xyzzy".')).toBeVisible()
})

test('a guest finds nothing they may not see', async ({ as, family }) => {
  const page = await as(family.nina)
  await page.goto('/')
  await search(page, 'a')
  await expect(page.getByRole('option').first()).toBeVisible()
  await expect(page.getByRole('option', { name: /apps-01|Add app|Users|Mietvertrag/ })).toHaveCount(
    0,
  )
})

test('a guest finds a film and reads nothing about servers', async ({ as, family }) => {
  const page = await as(family.nina)
  await page.goto('/')
  await expect(page.getByText(/Running now|Server load|Home network/)).toHaveCount(0)
  await search(page, 'metro')
  await expect(page.getByRole('option', { name: /Metropolis/ })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Metropolis')).toBeVisible()
  await expect(page.getByText(/Version|Log|State|Running/)).toHaveCount(0)
  await accessible(page)
})

for (const path of ['/alerts', '/activity']) {
  test(`${path} has no accessibility violations`, async ({ page }) => {
    await page.goto(path)
    await expect(title(page)).toBeVisible()
    await accessible(page)
  })
}

test('the whole row of a table leads to its entry', async ({ page }) => {
  await page.goto('/a/nginx')
  const cells = page.getByRole('row', { name: /films/ }).getByRole('cell')
  // The link of the row lies over the cell, so the cell itself never gets the click.
  await cells.last().click({ force: true })
  await expect(title(page)).toHaveText('films.example.ch')
})

test('mutes an alert for a day and takes it back', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Sample data' }).click()
  await page.getByRole('menuitem', { name: 'Two problems' }).click()
  await page.getByRole('link', { name: 'Alerts, 2' }).click()
  await accessible(page)
  await page.getByRole('button', { name: 'Actions for Immich does not answer.' }).click()
  await page.getByRole('menuitem', { name: '1 day' }).click()
  await expect(page.getByText(/Muted until/)).toBeVisible()
  await page.getByRole('button', { name: 'Unmute' }).click()
  await expect(page.getByText(/Muted until/)).toBeHidden()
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

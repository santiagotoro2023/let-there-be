import { connect } from '../house.ts'
import { accessible, expect, test, title } from './test.ts'

test('search narrows the catalogue, an empty result says what to do', async ({ page }) => {
  await page.goto('/add')
  const found = (name: string) => page.getByRole('main').getByRole('link', { name })
  await expect(found('Navidrome')).toBeVisible()
  await accessible(page)
  const search = page.getByRole('searchbox', { name: 'Search for apps' })
  await search.fill('advertising')
  await expect(found('AdGuard Home')).toBeVisible()
  await expect(found('Navidrome')).toBeHidden()
  await search.fill('xyzzy')
  await expect(page.getByText('Nothing matches these filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(found('Navidrome')).toBeVisible()
})

test('connects an app of the catalogue, and others see it without a reload', async ({
  as,
  empty,
  neighbour,
}) => {
  const marco = await empty.setUp()
  const anna = await empty.add(marco, 'Anna')
  const [page, theirs] = [await as(marco), await as(anna)]
  await theirs.goto('/')
  await expect(theirs.getByText(/will show up here/)).toBeVisible()
  await page.goto('/add/jellyfin')
  await expect(title(page)).toHaveText('Jellyfin')
  await accessible(page)
  await page.getByRole('button', { name: 'I already have it' }).click()
  const sheet = page.getByRole('dialog', { name: 'Connect Jellyfin' })
  const address = sheet.getByLabel('Address')
  await expect(sheet.getByText('Jellyfin usually has port 8096.')).toBeVisible()
  await address.fill('localhost:1')
  await page.keyboard.press('Enter')
  await expect(sheet.getByText('localhost:1 does not answer.')).toBeVisible()
  await address.fill(neighbour.at('films'))
  await page.keyboard.press('Enter')
  await expect(sheet.getByText('The connection is not encrypted')).toBeVisible()
  // Same machine, and nothing against it: shown in here, unless somebody says no.
  await expect(sheet.getByRole('switch', { name: 'Show it inside this app' })).toBeChecked()
  await sheet.getByRole('combobox', { name: 'Who may use it' }).click()
  await page.getByRole('option', { name: 'Members', exact: true }).click()
  await accessible(page)
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()

  await expect(title(page)).toHaveText('Jellyfin')
  const inside = page.frameLocator('iframe[title="Jellyfin"]')
  await expect(inside.getByRole('heading', { name: 'This is films' })).toBeVisible()
  await accessible(page)

  const rail = theirs.getByRole('navigation', { name: 'Main navigation' })
  await rail.getByRole('link', { name: 'Jellyfin' }).click()
  const theirInside = theirs.frameLocator('iframe[title="Jellyfin"]')
  await expect(theirInside.getByRole('heading', { name: 'This is films' })).toBeVisible()
  await expect(theirs.getByRole('link', { name: 'Settings', exact: true })).toHaveCount(1)

  // The same address a second time.
  await page.goto('/add')
  await page.getByRole('button', { name: 'Any web app' }).click()
  const second = page.getByRole('dialog')
  await second.getByLabel('Address').fill(neighbour.at('films'))
  await page.keyboard.press('Enter')
  await second.getByLabel('Name').fill('Films')
  await second.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(second.getByText('An app is already connected under this address.')).toBeVisible()
})

test('a certificate nobody vouches for is shown, trusted once, and watched', async ({
  as,
  empty,
  neighbour,
}) => {
  const page = await as(await empty.setUp())
  await page.goto('/add')
  await page.getByRole('button', { name: 'Any web app' }).click()
  const sheet = page.getByRole('dialog', { name: 'Connect a web app' })
  await sheet.getByLabel('Address').fill(neighbour.secureAt('printer'))
  await page.keyboard.press('Enter')
  await expect(sheet.getByText(/^(?:[\dA-F]{2}:){31}[\dA-F]{2}$/)).toBeVisible()
  await accessible(page)
  await expect(sheet.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0)
  await sheet.getByRole('switch', { name: 'Trust this certificate' }).click()
  await sheet.getByLabel('Name').fill('Printer')
  // The browser itself would not trust it inside a frame.
  await expect(sheet.getByRole('switch', { name: 'Show it inside this app' })).not.toBeChecked()
  await sheet.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(title(page)).toHaveText('Printer')
  await expect(page.getByRole('main').getByText('Running', { exact: true })).toBeVisible()
  await accessible(page)
  await page.getByRole('main').getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByText('Confirmed by you')).toBeVisible()
})

test('settings: another name, another address, how often, and away with it', async ({
  as,
  empty,
  neighbour,
}) => {
  const marco = await empty.setUp()
  const id = await connect(marco, { name: 'Films', address: neighbour.at('films') })
  neighbour.let('strict', { headers: { 'x-frame-options': 'DENY' } })
  const page = await as(marco)
  await page.goto(`/a/${id}/settings`)
  await expect(title(page)).toHaveText('Settings of Films')
  await accessible(page)

  await page.getByRole('button', { name: 'Change', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Change address' })
  await sheet.getByLabel('Address').fill(neighbour.at('strict'))
  await page.keyboard.press('Enter')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText(neighbour.at('strict'))).toBeVisible()

  await page.getByRole('tab', { name: 'Look' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Cinema')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Settings of Cinema')
  await accessible(page)

  await page.getByRole('tab', { name: 'Behaviour' }).click()
  await accessible(page)
  const embed = page.getByRole('switch', { name: 'Show it inside this app' })
  await embed.click()
  await expect(page.getByRole('alert').getByText('Cinema cannot be shown here.')).toBeVisible()
  await expect(embed).not.toBeChecked()
  const answers = page.getByRole('textbox', { name: 'Answers that mean it is alive' })
  await answers.fill('200, nine')
  await expect(page.getByText(/^Enter numbers from 100 to 599/)).toBeVisible()
  await answers.fill('200, 418')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Save' })).toBeHidden()
  await page.getByRole('combobox', { name: 'Ask whether it answers' }).click()
  await page.getByRole('option', { name: 'Every 15 minutes' }).click()
  await page.reload()
  await page.getByRole('tab', { name: 'Behaviour' }).click()
  await expect(answers).toHaveValue('200, 418')
  await expect(page.getByRole('combobox', { name: 'Ask whether it answers' })).toContainText('15')

  for (const tab of ['Access', 'What it can do']) {
    await page.getByRole('tab', { name: tab }).click()
    await accessible(page)
  }
  await page.getByRole('tab', { name: 'Connection' }).click()
  await page.getByRole('button', { name: 'Disconnect Cinema' }).click()
  const question = page.getByRole('dialog', { name: 'Disconnect Cinema?' })
  const away = question.getByRole('button', { name: 'Disconnect Cinema' })
  await expect(away).toBeDisabled()
  await question.getByRole('textbox').fill('Cinema')
  await accessible(page)
  await away.click()
  await expect(title(page)).toHaveText('Apps')
  await expect(page.getByRole('link', { name: 'Cinema' })).toHaveCount(0)
})

test('an open app stays open when it goes away, and one that was away opens when it is back', async ({
  as,
  empty,
  neighbour,
}) => {
  test.setTimeout(60_000)
  const marco = await empty.setUp()
  const id = await connect(marco, {
    name: 'Notes',
    address: neighbour.at('notes'),
    embed: true,
  })
  const page = await as(marco)
  await page.goto(`/a/${id}`)
  const note = page.frameLocator('iframe[title="Notes"]').getByLabel('Note')
  await note.fill('Milk')

  neighbour.let('notes', { down: true })
  await marco.client.patch(`/apps/${id}`, { settings: { minutes: 1 } })
  await expect(page.getByText('Not reachable', { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  })
  await expect(note).toHaveValue('Milk')

  await page.reload()
  await expect(page.getByText('Notes does not answer.')).toBeVisible()
  await accessible(page)
  neighbour.let('notes')
  // Asks at once instead of within a minute.
  await marco.client.patch(`/apps/${id}`, { settings: { minutes: 5 } })
  await expect(note).toHaveValue('', { timeout: 15_000 })
})

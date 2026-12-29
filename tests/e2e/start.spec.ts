import { codeOf, goodPassword } from '../house.ts'
import { accessible, expect, test, title } from './test.ts'

test('the wizard leads by keyboard to a working app, and a reload loses nothing', async ({
  browser,
  empty,
  viewport,
}) => {
  test.setTimeout(60_000)
  const context = await browser.newContext({
    baseURL: empty.address,
    viewport,
    storageState: { cookies: [], origins: [] },
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('console', (message) => {
    // The browser itself writes down every refused request, such as a wrong code.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      errors.push(message.text())
    }
  })
  await page.goto('/')
  await expect(page).toHaveURL('/setup/language')
  await expect(title(page)).toHaveText('Which language?')
  await accessible(page)
  await page.keyboard.type('nope')
  await page.keyboard.press('Enter')
  await expect(page.getByText('This is not the code from the installation.')).toBeVisible()
  await page.getByRole('textbox', { name: 'Setup code' }).fill(empty.setupCode)
  await page.keyboard.press('Enter')

  await expect(title(page)).toHaveText('Who are you?')
  await page.keyboard.type('Marco')
  await page.getByLabel('Password', { exact: true }).fill('kurz')
  await expect(page.getByText('8 more characters.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled()
  await page.getByLabel('Password', { exact: true }).fill(goodPassword)
  await accessible(page)
  await page.keyboard.press('Enter')

  await expect(title(page)).toHaveText("How do you want to prove it's you?")
  // An owner cannot go around this step.
  await page.goto('/')
  await expect(page).toHaveURL('/setup/factor')
  await page.getByRole('radio', { name: /Authenticator app/ }).click()
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
  await accessible(page)
  const key = await page.getByRole('textbox', { name: 'Key' }).inputValue()
  const code = page.getByRole('textbox', { name: 'Code', exact: true })
  await code.fill('000000')
  await expect(page.getByText('This code is wrong or too old.')).toBeVisible()
  await code.fill(codeOf(key.replaceAll(' ', '')))
  await expect(
    page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem'),
  ).toHaveCount(10)
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled()
  await page.getByRole('checkbox', { name: 'I have saved them' }).click()
  await accessible(page)
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(title(page)).toHaveText('How should it look?')
  await accessible(page)
  await page.reload()
  await expect(title(page)).toHaveText('How should it look?')
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(page.getByText('Authenticator app connected')).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(title(page)).toHaveText('Where should your apps run?')
  await accessible(page)
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Where should your data and backups go?')
  await page.getByRole('combobox', { name: 'Backups' }).click()
  // The open list floats outside of the landmarks, which axe only knows from dialogs. So the
  // list is checked by itself, and the whole page once it is closed.
  await accessible(page, '[role="listbox"]')
  await page.getByRole('option', { name: /^tank/ }).click()
  await expect(page.getByRole('listbox')).toBeHidden()
  await expect(page.getByText('If the disk fails, both are gone.')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(title(page)).toHaveText('Do you have a domain?')
  await accessible(page)
  await page.getByRole('button', { name: 'Skip for now' }).click()

  await expect(title(page)).toHaveText('What should be your first app?')
  await page.getByRole('radio', { name: /Jellyfin/ }).click()
  await accessible(page)
  await page.getByRole('button', { name: 'Install Jellyfin' }).click()
  await expect(title(page)).toHaveText('Let there be Jellyfin.', { timeout: 30_000 })
  await accessible(page)
  await page.getByRole('button', { name: "I'll find my way" }).click()

  // What was skipped waits on Home, and only that.
  await expect(page.getByText('Set up your domain')).toBeVisible()
  await expect(page.getByText('Choose where your apps run')).toBeHidden()
  await page.getByRole('link', { name: 'Set up', exact: true }).click()
  await expect(title(page)).toHaveText('Do you have a domain?')
  await page.getByRole('textbox', { name: 'Domain' }).fill('example.ch')
  await page.getByLabel('Access key for its DNS').fill('sample')
  await page.keyboard.press('Enter')
  await expect(page.getByText('It works')).toBeVisible()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Everything is set up.')).toBeVisible()
  expect(errors).toEqual([])
})

test('nobody jumps ahead in the wizard by typing an address', async ({ browser, empty, page }) => {
  await page.goto('/setup/app')
  await expect(page).toHaveURL('/')
  const first = await browser.newPage({ storageState: { cookies: [], origins: [] } })
  for (const path of ['/setup/app', '/setup/factor', '/sign-in', '/settings/users']) {
    await first.goto(empty.address + path)
    await expect(first).toHaveURL(`${empty.address}/setup/language`)
  }
  await first.close()
})

for (const [name, steps] of [
  ['marco', 6],
  ['anna', 4],
  ['nina', 3],
] as const) {
  test(`the tour shows ${name} every step and finds each target`, async ({ as, family }) => {
    const page = await as(family[name])
    await page.goto('/')
    await page.getByRole('button', { name: 'Help', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Show me around' }).click()
    const tour = page.getByRole('dialog', { name: 'Tour' })
    for (let step = 1; step <= steps; step += 1) {
      // A step without its target would be left out, and the count would jump.
      await expect(tour).toContainText(`${String(step)} of ${String(steps)}`)
      const button = tour.getByRole('button', { name: step === steps ? 'Done' : 'Next' })
      await expect(button).toBeFocused()
      await page.keyboard.press(step === steps ? 'Enter' : 'ArrowRight')
    }
    await expect(tour).toBeHidden()
  })
}

test('the target of the tour works, and Escape ends the tour', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Show me around' }).click()
  const tour = page.getByRole('dialog', { name: 'Tour' })
  await tour.getByRole('button', { name: 'Next' }).click()
  await tour.getByRole('button', { name: 'Next' }).click()
  await expect(tour).toContainText('3 of 6')
  await page.keyboard.press('Control+k')
  const search = page.getByRole('combobox', { name: 'Search' })
  await expect(search).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(search).toBeHidden()
  await expect(tour).toContainText('3 of 6')
  await tour.getByRole('button', { name: 'Next' }).focus()
  await page.keyboard.press('Escape')
  await expect(tour).toBeHidden()
})

test('copies without a certificate, as right after the installation', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    // What browsers do when the page is opened by its IP address.
    const real = navigator.clipboard
    Object.assign(window, { readCopied: () => real.readText() })
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  await page.goto('/lab/hosts')
  await page.getByRole('main').getByRole('button', { name: 'Add host' }).click()
  const line = await page.getByRole('dialog').getByRole('textbox').first().inputValue()
  const copy = page.getByRole('dialog').getByRole('button', { name: /^Copy/ })
  await copy.click()
  await expect(copy).toBeFocused()
  expect(line).not.toBe('')
  expect(await page.evaluate('readCopied()')).toBe(line)
})

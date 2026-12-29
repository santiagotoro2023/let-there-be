import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const title = (page: Page) => page.getByRole('heading', { level: 1 })
async function accessible(page: Page, part?: string) {
  const builder = new AxeBuilder({ page })
  const { violations } = await (part ? builder.include(part) : builder).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
}
async function open(page: Page, entry: string) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Sample data' }).click()
  await page.getByRole('menuitem', { name: entry }).click()
}

test('the wizard leads by keyboard to a working app, and a reload loses nothing', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await open(page, 'First setup')
  await expect(title(page)).toHaveText('Which language?')
  await accessible(page)
  await page.keyboard.type('nope')
  await page.keyboard.press('Enter')
  await expect(page.getByText('This is not the code from the installation.')).toBeVisible()
  await page.getByRole('textbox', { name: 'Setup code' }).fill('A7F2-K9QD')
  await page.keyboard.press('Enter')

  await expect(title(page)).toHaveText('Who are you?')
  await page.keyboard.type('Marco')
  await page.getByLabel('Password', { exact: true }).fill('kurz')
  await expect(page.getByText('8 more characters.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled()
  await page.getByLabel('Password', { exact: true }).fill('lampe regnet leise blau')
  await accessible(page)
  await page.keyboard.press('Enter')

  await expect(title(page)).toHaveText("How do you want to prove it's you?")
  await page.getByRole('radio', { name: /Authenticator app/ }).click()
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
  await accessible(page)
  await page.getByRole('textbox', { name: 'Code', exact: true }).fill('123456')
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
})

test('nobody jumps ahead in the wizard by typing an address', async ({ page }) => {
  await page.goto('/setup/app')
  await expect(page).toHaveURL('/')
  await open(page, 'First setup')
  await expect(title(page)).toHaveText('Which language?')
  await page.goto('/setup/app')
  await expect(page).toHaveURL('/setup/language')
})

test('an invited person sets up only themselves and gets a short tour', async ({ page }) => {
  await open(page, 'Invitation for Anna')
  await expect(page.getByRole('textbox', { name: 'Setup code' })).toBeHidden()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Password', { exact: true }).fill('lampe regnet leise blau')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await expect(title(page)).toHaveText('How should it look?')
  await page.getByRole('button', { name: 'Next' }).click()
  const tour = page.getByRole('dialog', { name: 'Tour' })
  await expect(tour).toContainText('1 of 4')
  await accessible(page)
})

const tours = [
  ['Marco, Owner', 6],
  ['Anna, Member', 4],
  ['Nina, Guest', 3],
] as const
for (const [person, steps] of tours) {
  test(`the tour shows ${person} every step and finds each target`, async ({ page }) => {
    await page.goto('/')
    if (steps < 6) {
      await page.getByRole('button', { name: 'Sample data' }).click()
      await page.getByRole('menuitem', { name: person }).click()
      await expect(page.getByRole('menu')).toBeHidden()
    }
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

test('signs in with name, password and code, and never says what was wrong', async ({ page }) => {
  await page.goto('/sign-in')
  await accessible(page)
  await page.getByRole('textbox', { name: 'Name' }).fill('Nobody')
  await page.getByLabel('Password').fill('sample')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Name or password is wrong. Check both.')).toBeVisible()
  await page.getByRole('textbox', { name: 'Name' }).fill('luca')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Enter your code')
  await accessible(page)
  await page.keyboard.type('123456')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('link', { name: 'Add app' })).toBeHidden()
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

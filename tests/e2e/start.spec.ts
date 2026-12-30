import { codeOf, goodPassword } from '../house.ts'
import { accessible, expect, test, title } from './test.ts'

test('the wizard leads by keyboard to Home, and a reload loses nothing', async ({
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
  await page.getByRole('radio', { name: /^I only want to connect/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()

  // Then the tour begins, on a Home that says what to do first.
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('dialog', { name: 'Tour' })).toContainText('1 of 6')
  await accessible(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Connect an app' })).toBeVisible()
  await page.goto('/setup/look')
  await expect(page).toHaveURL('/')
  expect(errors).toEqual([])
})

test('a browser that is closed at any step of the wizard goes on where it was', async ({
  browser,
  empty,
}) => {
  test.setTimeout(60_000)
  const open = (state?: string) =>
    browser.newContext({
      baseURL: empty.address,
      storageState: state
        ? (JSON.parse(state) as { cookies: []; origins: [] })
        : { cookies: [], origins: [] },
    })
  let context = await open()
  let page = await context.newPage()
  /** What the browser has on disk is all that is left. */
  const closeAndComeBack = async () => {
    const state = JSON.stringify(await context.storageState())
    await context.close()
    context = await open(state)
    page = await context.newPage()
    await page.goto('/')
  }
  await page.goto('/')
  await closeAndComeBack()
  await expect(title(page)).toHaveText('Which language?')
  await page.getByRole('textbox', { name: 'Setup code' }).fill(empty.setupCode)
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Who are you?')

  await closeAndComeBack()
  await expect(title(page)).toHaveText('Who are you?')
  await page.getByLabel('Name', { exact: true }).fill('Marco')
  await page.getByLabel('Password', { exact: true }).fill(goodPassword)
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText("How do you want to prove it's you?")

  await closeAndComeBack()
  await expect(title(page)).toHaveText("How do you want to prove it's you?")
  await page.getByRole('radio', { name: /Authenticator app/ }).click()
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()

  // The app on the phone knows the key already, the server not yet that it does.
  await closeAndComeBack()
  await page.getByRole('radio', { name: /Authenticator app/ }).click()
  const key = await page.getByRole('textbox', { name: 'Key' }).inputValue()
  const code = page.getByRole('textbox', { name: 'Code', exact: true })
  await code.fill(codeOf(key.replaceAll(' ', '')))
  const codes = () => page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem')
  await expect(codes()).toHaveCount(10)

  // Nobody has said that the codes are safe, so there have to be codes to save.
  await closeAndComeBack()
  await expect(title(page)).toHaveText("How do you want to prove it's you?")
  await expect(codes()).toHaveCount(10)
  await page.getByRole('checkbox', { name: 'I have saved them' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(title(page)).toHaveText('How should it look?')

  await closeAndComeBack()
  await expect(title(page)).toHaveText('How should it look?')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(title(page)).toHaveText('Where should your apps run?')

  await closeAndComeBack()
  await expect(title(page)).toHaveText('Where should your apps run?')
  await page.getByRole('radio', { name: /^I only want to connect/ }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('dialog', { name: 'Tour' })).toContainText('1 of 6')

  // The wizard is over. The tour has begun once, from now on it is in the help menu.
  await closeAndComeBack()
  await expect(page.getByRole('link', { name: 'Connect an app' })).toBeVisible()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('dialog', { name: 'Tour' })).toBeHidden()
  await context.close()
})

test('nobody jumps ahead in the wizard by typing an address', async ({ browser, empty, page }) => {
  await page.goto('/setup/look')
  await expect(page).toHaveURL('/')
  const first = await browser.newPage({ storageState: { cookies: [], origins: [] } })
  for (const path of ['/setup/look', '/setup/factor', '/sign-in', '/settings/users']) {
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

for (const width of [1024, 1920]) {
  test(`the tour fits ${String(width)}px in German and can be skipped at every step`, async ({
    page,
    family,
  }) => {
    test.setTimeout(60_000)
    const size = { width, height: 800 }
    await page.setViewportSize(size)
    await family.marco.client.patch('/me/preferences', { language: 'de' })
    await page.goto('/')
    const tour = page.getByRole('dialog', { name: 'Rundgang' })
    for (let step = 1; step <= 6; step += 1) {
      await page.getByRole('button', { name: 'Hilfe', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Zeig mir alles' }).click()
      for (let next = 1; next < step; next += 1) {
        await expect(tour).toContainText(`${String(next)} von 6`)
        await expect(tour.getByRole('button', { name: 'Weiter' })).toBeFocused()
        await page.keyboard.press('ArrowRight')
      }
      await expect(tour).toContainText(`${String(step)} von 6`)
      const box = await tour.boundingBox()
      expect(box?.x).toBeGreaterThanOrEqual(0)
      expect(box?.y).toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width)
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(size.height)
      // At the end, being done and leaving are the same.
      const leave = step === 6 ? 'Fertig' : 'Rundgang beenden'
      await tour.getByRole('button', { name: leave }).click()
      await expect(tour).toBeHidden()
    }
  })
}

test('the tour begins by itself once, for each person', async ({ as, family }) => {
  const ines = await family.add(family.marco, 'Ines', { toured: false })
  const page = await as(ines)
  await page.goto('/apps')
  const tour = page.getByRole('dialog', { name: 'Tour' })
  await expect(tour).toContainText('1 of 4')
  await tour.getByRole('button', { name: 'Skip tour' }).click()
  await expect(tour).toBeHidden()

  // Also on another device.
  const other = await as(ines)
  await other.goto('/')
  await expect(title(other)).toBeVisible()
  await expect(other.getByRole('button', { name: 'Help', exact: true })).toBeVisible()
  await expect(other.getByRole('dialog', { name: 'Tour' })).toBeHidden()
})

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

test('copies without a certificate, as right after the installation', async ({ page }) => {
  await page.addInitScript(() => {
    // What browsers do when the page is opened by its IP address.
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  await page.goto('/settings/providers')
  await page.getByRole('button', { name: 'Add provider' }).click()
  const line = await page.getByRole('dialog').getByLabel('Return address').inputValue()
  const copy = page.getByRole('dialog').getByRole('button', { name: /^Copy/ })
  await copy.click()
  await expect(copy).toBeFocused()
  expect(line).not.toBe('')
  const field = page.getByRole('dialog').getByRole('textbox', { name: 'Name', exact: true })
  await field.fill('')
  await field.press('ControlOrMeta+V')
  await expect(field).toHaveValue(line)
})

test('whoever skips what can be skipped has a working app, and finds it again later', async ({
  as,
  family,
}) => {
  const answer = await family.marco.client.post<{ link: string }>('/invitations', {
    ...{ displayName: 'Skipping Sam', roleId: 'member', groupIds: [] },
  })
  const page = await as(undefined)
  await page.goto(`/invitation${new URL(answer.link).hash}`)
  await expect(title(page)).toHaveText('Which language?')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Password', { exact: true }).fill('violet-lamp-on-the-roof')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(title(page)).toHaveText("How do you want to prove it's you?")
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await expect(title(page)).toHaveText('How should it look?')
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await page.getByRole('button', { name: 'Skip tour' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('main').getByRole('link').first()).toBeVisible()

  await page.goto('/settings/account')
  await expect(page.getByRole('main').getByText('Authenticator app', { exact: true })).toBeVisible()
  await page.goto('/settings/appearance')
  await expect(title(page)).toHaveText('Appearance')
})

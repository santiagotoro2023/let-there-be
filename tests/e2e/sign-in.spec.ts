import { codeOf, goodPassword, type Resident } from '../house.ts'
import { accessible, expect, test, title, type Page } from './test.ts'

const signIn = async (page: Page, { name }: Resident) => {
  await page.getByRole('textbox', { name: 'Name' }).fill(name)
  await page.getByLabel('Password').fill(goodPassword)
  await page.keyboard.press('Enter')
}

const onlyChromium = 'only Chromium can pretend to have a fingerprint reader'

/** A fingerprint reader that always says yes. */
async function withFingerprint(page: Page) {
  const session = await page.context().newCDPSession(page)
  await session.send('WebAuthn.enable')
  await session.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
}

test('signs in with name, password and code, goes where it was asked to, and signs out', async ({
  as,
  family,
}) => {
  const paul = await family.add(family.marco, 'Paul', { app: true })
  const page = await as(undefined)
  await page.goto('/settings/appearance')
  await expect(page).toHaveURL('/sign-in')
  await accessible(page)
  await page.getByRole('textbox', { name: 'Name' }).fill('Nobody')
  await page.getByLabel('Password').fill('wrong')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Name or password is wrong. Check both.')).toBeVisible()
  await signIn(page, paul)
  await expect(title(page)).toHaveText('Enter your code')
  await accessible(page)
  await page.keyboard.type('000000')
  await page.keyboard.press('Enter')
  await expect(page.getByText('This code is wrong or too old.')).toBeVisible()
  // The code of this half minute was used when the app was connected.
  await page.getByRole('textbox', { name: 'Code' }).fill(codeOf(paul.key ?? '', 1))
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Appearance')

  await page.getByRole('button', { name: 'Paul' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(title(page)).toHaveText('Sign in')
  await page.goto('/')
  await expect(page).toHaveURL('/sign-in')
})

test('from the code back to the name', async ({ as, family }) => {
  const page = await as(undefined)
  await page.goto('/sign-in')
  await signIn(page, family.luca)
  await expect(title(page)).toHaveText('Enter your code')
  await page.reload()
  await expect(title(page)).toHaveText('Enter your code')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(title(page)).toHaveText('Sign in')
})

test('a passkey is created, signs in and is removed', async ({ as, family, browserName }) => {
  test.skip(browserName !== 'chromium', onlyChromium)
  const kim = await family.add(family.marco, 'Kim')
  const page = await as(kim)
  await withFingerprint(page)
  await page.goto('/settings/account')
  await page.getByRole('button', { name: 'Add', exact: true }).first().click()
  await expect(page.getByText('Passkey created')).toBeVisible()
  await page.getByRole('main').getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByRole('button', { name: 'Sign in with passkey' }).click()
  await expect(title(page)).toHaveText('Everything is running.')
  await page.goto('/settings/account')
  await page.getByRole('button', { name: /^Remove / }).click()
  await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(0)
})

test('the first step of the wizard for owners works with a passkey', async ({
  browser,
  browserName,
  empty,
}) => {
  test.skip(browserName !== 'chromium', onlyChromium)
  const page = await browser.newPage({ storageState: { cookies: [], origins: [] } })
  await withFingerprint(page)
  await page.goto(empty.address)
  await page.getByRole('textbox', { name: 'Setup code' }).fill(empty.setupCode)
  await page.keyboard.press('Enter')
  await page.getByLabel('Name').fill('Marco')
  await page.getByLabel('Password', { exact: true }).fill(goodPassword)
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Create passkey' }).click()
  await page.getByRole('checkbox', { name: 'I have saved them' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(title(page)).toHaveText('How should it look?')
  await page.close()
})

test('whoever has to add a second factor sees only that', async ({ as, family }) => {
  const tom = await family.add(family.marco, 'Tom')
  await family.marco.client.patch(`/people/${tom.id}`, { roleId: 'admin' })
  const page = await as(undefined)
  await page.goto('/sign-in')
  await signIn(page, tom)
  await expect(page).toHaveURL('/setup/factor')
  await expect(page.getByText('Your account needs a second proof')).toBeVisible()
  await accessible(page)
  await page.getByRole('radio', { name: /Authenticator app/ }).click()
  const key = await page.getByRole('textbox', { name: 'Key' }).inputValue()
  await page
    .getByRole('textbox', { name: 'Code', exact: true })
    .fill(codeOf(key.replaceAll(' ', '')))
  await page.getByRole('checkbox', { name: 'I have saved them' }).click()
  await page.getByRole('button', { name: /^(Next|Save)$/ }).click()
  await expect(title(page)).toHaveText('Everything is running.')
  await expect(page.getByRole('link', { name: 'Add app' })).toBeVisible()
})

test('a change that opens doors asks who it is, and then goes on', async ({ as, family }) => {
  const rosa = await family.add(family.marco, 'Rosa')
  const page = await as(rosa)
  await page.goto('/settings/account')
  family.forgetProofs()
  const change = async () => {
    await page.getByRole('button', { name: 'Change password' }).click()
    await page.getByLabel('Password', { exact: true }).fill('quiet-harbour-in-november')
    await page.keyboard.press('Enter')
  }
  await change()
  const proof = page.getByRole('dialog', { name: "Confirm it's you" })
  await expect(proof).toBeVisible()
  await accessible(page)
  await proof.getByRole('button', { name: 'Cancel' }).click()
  await expect(proof).toBeHidden()
  await page.getByRole('dialog').getByRole('button', { name: 'Change password' }).click()
  await proof.getByLabel('Password').fill('wrong')
  await page.keyboard.press('Enter')
  await expect(proof.getByText('This is not right.')).toBeVisible()
  await proof.getByLabel('Password').fill(goodPassword)
  await page.keyboard.press('Enter')
  await expect(page.getByText('Password changed')).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'New password' })).toHaveCount(0)
})

test('an owner gives somebody a way back in', async ({ page, as, family }) => {
  const olga = await family.add(family.marco, 'Olga')
  await page.goto(`/settings/users/${olga.id}`)
  await page.getByRole('button', { name: 'Actions for Olga' }).click()
  await page.getByRole('menuitem', { name: 'Create a way back in' }).click()
  const link = await page.getByLabel('Link for Olga').inputValue()
  const theirs = await as(undefined)
  await theirs.goto(link)
  await theirs.getByRole('button', { name: 'Next' }).click()
  await expect(title(theirs)).toHaveText('Set a new password')
  await theirs.getByLabel('Password', { exact: true }).fill('quiet-harbour-in-november')
  await theirs.keyboard.press('Enter')
  await expect(title(theirs)).toHaveText("How do you want to prove it's you?")
})

test('signs out other devices', async ({ as, family }) => {
  const max = await family.add(family.marco, 'Max')
  const other = await as(undefined)
  await other.goto('/sign-in')
  await signIn(other, max)
  await expect(title(other)).toHaveText('Everything is running.')
  const page = await as(max)
  await page.goto('/settings/account')
  await page.getByRole('button', { name: 'Sign out others' }).click()
  await expect(page.getByRole('button', { name: 'Sign out others' })).toHaveCount(0)
  await other.reload()
  await expect(title(other)).toHaveText('Sign in')
})

test('without a server the page says so and goes on by itself', async ({ page }) => {
  await page.route('**/api/**', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByText('No connection to the server.')).toBeVisible()
  await accessible(page)
  await page.unroute('**/api/**')
  await expect(title(page)).toHaveText('Everything is running.')
})

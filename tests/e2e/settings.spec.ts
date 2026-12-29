import { FakeProvider } from '../../apps/server/src/testing/provider.ts'
import { goodPassword } from '../house.ts'
import { accessible, expect, test, title } from './test.ts'

test('appearance changes at once, marks what changed and goes back', async ({ page }) => {
  await page.goto('/settings/appearance')
  await accessible(page)
  const root = page.locator('html')
  await page.getByRole('button', { name: 'Plain' }).click()
  await expect(root).toHaveAttribute('data-density', 'compact')
  await page.getByRole('button', { name: 'Reset Density to default' }).click()
  await expect(root).toHaveAttribute('data-density', 'default')
  await expect(page.getByRole('button', { name: 'Reset Density to default' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to default' }).click()
  await expect(page.getByRole('button', { name: 'Statue' }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page
    .getByRole('region', { name: 'Notifications' })
    .getByRole('button', { name: 'Undo' })
    .click()
  await expect(page.getByRole('button', { name: 'Reset Accent to default' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Reset Accent to default' })).toBeVisible()
  await page.getByRole('button', { name: 'Deutsch' }).click()
  await expect(title(page)).toHaveText('Darstellung')
})

for (const name of [
  'account',
  'users',
  'groups',
  'roles',
  'providers',
  'networks',
  'defaults',
  'about',
]) {
  test(`${name} has no accessibility violations`, async ({ page }) => {
    await page.goto(`/settings/${name}`)
    await expect(title(page)).toBeVisible()
    await expect(page.getByRole('status', { name: 'Loading' })).toHaveCount(0)
    await accessible(page)
  })
}

for (const who of ['anna', 'marco'] as const) {
  test(`the page of ${who} has no accessibility violations`, async ({ page, family }) => {
    await page.goto(`/settings/users/${family[who].id}`)
    await expect(title(page)).toHaveText(family[who].name)
    await accessible(page)
  })
}

test('an invitation leads from the link to an account, and works once', async ({
  page,
  as,
  family,
}) => {
  await page.goto('/settings/users')
  await page.getByRole('button', { name: 'Invite person' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('button', { name: 'Create link' })).toBeDisabled()
  await sheet.getByLabel('Name').fill('Eva')
  await sheet.getByRole('radio', { name: 'Guest' }).click()
  await accessible(page)
  await sheet.getByRole('button', { name: 'Create link' }).click()
  const link = await sheet.getByLabel('Link for Eva').inputValue()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('row', { name: /Eva/ })).toContainText('Invited')

  const eva = await as(undefined)
  await eva.goto(link)
  await expect(title(eva)).toHaveText('Which language?')
  expect(eva.url()).toBe(`${family.address}/setup/language`)
  await eva.getByRole('button', { name: 'Next' }).click()
  await expect(eva.getByLabel('Name')).toHaveValue('Eva')
  await eva.getByLabel('Password', { exact: true }).fill(goodPassword)
  await eva.keyboard.press('Enter')
  await eva.getByRole('button', { name: 'Skip for now' }).click()
  await expect(title(eva)).toHaveText('How should it look?')
  await eva.getByRole('button', { name: 'Next' }).click()
  await expect(eva.getByRole('dialog', { name: 'Tour' })).toContainText('1 of 3')
  await accessible(eva)

  const late = await as(undefined)
  await late.goto(link)
  await expect(late.getByText('This link was used already, or it is too old.')).toBeVisible()
  await accessible(late)
  await late.getByRole('link', { name: 'Go to sign-in' }).click()
  await expect(title(late)).toHaveText('Sign in')

  await page.reload()
  await expect(page.getByRole('row', { name: /Eva/ })).toContainText('Active')
})

test('an invitation can be withdrawn', async ({ page }) => {
  await page.goto('/settings/users')
  await page.getByRole('button', { name: 'Invite person' }).click()
  await page.getByRole('dialog').getByLabel('Name').fill('Otto')
  await page.getByRole('button', { name: 'Create link' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Actions for Otto' }).click()
  await page.getByRole('menuitem', { name: 'Withdraw invitation' }).click()
  await expect(page.getByRole('row', { name: /Otto/ })).toHaveCount(0)
})

test('deleting somebody asks for the name and ends their session', async ({ page, as, family }) => {
  const vera = await family.add(family.marco, 'Vera')
  const theirs = await as(vera)
  await theirs.goto('/')
  await expect(theirs.getByRole('button', { name: 'Vera' })).toBeVisible()

  await page.goto(`/settings/users/${vera.id}`)
  await page.getByRole('button', { name: 'Actions for Vera' }).click()
  await page.getByRole('menuitem', { name: 'Delete Vera' }).click()
  const dialog = page.getByRole('dialog')
  const confirm = dialog.getByRole('button', { name: 'Delete Vera' })
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel('Type Vera to confirm').fill('Vera')
  await confirm.click()
  await expect(title(page)).toHaveText('Users')
  await expect(page.getByRole('row', { name: /Marco/ })).toHaveCount(1)
  await expect(page.getByRole('row', { name: /Vera/ })).toHaveCount(0)

  await theirs.reload()
  await expect(title(theirs)).toHaveText('Sign in')
})

test('resetting a second factor asks first', async ({ page, family }) => {
  const otto = await family.add(family.marco, 'Otto', { app: true })
  await page.goto(`/settings/users/${otto.id}`)
  await page.getByRole('button', { name: 'Actions for Otto' }).click()
  await page.getByRole('menuitem', { name: 'Reset second factor' }).click()
  const dialog = page.getByRole('dialog', { name: 'Reset the second factor of Otto?' })
  await dialog.getByRole('button', { name: 'Reset second factor' }).click()
  await expect(page.getByText('Second factor of Otto reset')).toBeVisible()
  await expect(page.getByText('Missing')).toBeVisible()
})

test('blocking signs somebody out at once and can be undone', async ({ page, as, family }) => {
  const ben = await family.add(family.marco, 'Ben')
  await page.goto('/settings/users')
  await page.getByRole('button', { name: 'Actions for Ben' }).click()
  await page.getByRole('menuitem', { name: 'Block' }).click()
  await expect(page.getByRole('row', { name: /Ben/ })).toContainText('Blocked')
  const theirs = await as(ben)
  await theirs.goto('/')
  await expect(title(theirs)).toHaveText('Sign in')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('row', { name: /Ben/ })).toContainText('Active')
})

test('the only owner stays the owner, and the page says why', async ({ page, family }) => {
  await page.goto(`/settings/users/${family.marco.id}`)
  await page.getByRole('combobox', { name: 'Role' }).click()
  await page.getByRole('option', { name: 'Admin' }).click()
  await expect(page.getByText('There must always be an owner.').first()).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Role' })).toContainText('Owner')
})

test('a group gives rights, and the page of a person says where they come from', async ({
  page,
  family,
}) => {
  const ida = await family.add(family.marco, 'Ida')
  const name = `Films ${ida.id.slice(-4)}`
  await page.goto('/settings/groups')
  await page.getByRole('button', { name: 'New group' }).click()
  await page.getByRole('dialog').getByLabel('Name').fill(name)
  await page.keyboard.press('Enter')
  const group = page.getByRole('region', { name })
  const use = group.getByRole('group', { name: 'Rights for NGINX' }).getByRole('button', {
    name: 'Use',
  })
  await use.click()
  await expect(use).toHaveAttribute('aria-pressed', 'true')

  await page.goto(`/settings/users/${ida.id}`)
  await page.getByRole('checkbox', { name }).click()
  await expect(page.getByText('Use NGINX')).toBeVisible()
  await expect(page.getByText(`From the group ${name}`)).toBeVisible()
})

test('a role can be copied, demand a second factor, and be deleted', async ({ page }, info) => {
  const name = `Helper ${info.testId.slice(-4)}`
  await page.goto('/settings/roles')
  await page.getByRole('button', { name: 'Actions for Member' }).click()
  await page.getByRole('menuitem', { name: 'Copy Member' }).click()
  await page.getByRole('dialog').getByLabel('Name').fill(name)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true')
  const demand = page.getByRole('switch', { name: 'Demand a second factor' })
  await demand.click()
  await expect(demand).toBeChecked()
  await page.getByRole('button', { name: `Actions for ${name}` }).click()
  await page.getByRole('menuitem', { name: `Delete ${name}` }).click()
  await expect(page.getByRole('tab', { name })).toHaveCount(0)
})

test('a menu that closes leaves the focus in the dialog it has opened', async ({
  page,
  browserName,
}) => {
  // On a slow computer the menu is still closing when the dialog already has the focus. Only
  // Chromium can be slowed down.
  if (browserName === 'chromium') {
    const browser = await page.context().newCDPSession(page)
    await browser.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  }
  await page.goto('/settings/roles')
  await page.getByRole('button', { name: 'Actions for Member' }).click()
  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    document.addEventListener('focusin', ({ target }) => {
      seen.push((target as Element).tagName)
    })
  })
  await page.getByRole('menuitem', { name: 'Copy Member' }).click()
  await expect(page.getByRole('dialog').getByLabel('Name')).toBeFocused()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.getByRole('dialog').getByLabel('Name')).toBeFocused()
  const seen = await page.evaluate<string[]>('seen')
  expect(seen.slice(seen.indexOf('INPUT'))).toEqual(['INPUT'])
})

test('viewing as somebody shows only what they may see', async ({ page, family }) => {
  await page.goto(`/settings/users/${family.anna.id}`)
  await page.getByRole('button', { name: 'View as Anna' }).click()
  await expect(title(page)).toHaveText('Everything is running.')
  const rail = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(rail.getByRole('link', { name: 'Paperless-ngx' })).toBeVisible()
  await expect(rail.getByRole('link', { name: 'Proxmox' })).toHaveCount(0)
  await expect(rail.getByRole('link', { name: 'Add app' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Viewing as Anna. Stop' }).click()
  await expect(rail.getByRole('link', { name: 'Proxmox' })).toBeVisible()
})

test('the internet stays closed until everything on the list is right', async ({ page }) => {
  await page.goto('/settings/networks')
  await expect(page.getByText('You are coming from 127.0.0.1, zone Home.')).toBeVisible()
  await page.getByRole('switch', { name: 'Sign-in from the internet' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/Anna.* have no second factor\./)).toBeVisible()
  await expect(dialog.getByText('There is no backup from the last 26 hours.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Allow sign-in' })).toBeDisabled()
  await accessible(page)
})

test('only what the server has confirmed opens the internet', async ({ page, family }) => {
  // The page believes that all is well. The server looks again.
  await page.route('**/api/networks/checks', (route) =>
    route.fulfill({ json: { certificate: true, without: [], proxy: true, backup: true } }),
  )
  await page.goto('/settings/networks')
  const open = page.getByRole('switch', { name: 'Sign-in from the internet' })
  await open.click()
  const dialog = page.getByRole('dialog', { name: 'Allow sign-in from the internet?' })
  const allow = dialog.getByRole('button', { name: 'Allow sign-in' })
  await expect(allow).toBeDisabled()
  const { hostname } = new URL(family.address)
  await dialog.getByLabel(`Type ${hostname} to confirm`).fill(hostname)
  await accessible(page)
  await allow.click()
  await expect(
    page.getByRole('alert').getByText('Not everything on the list is right yet.'),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(open).not.toBeChecked()
})

test('networks take a range, and nobody shuts themselves out', async ({ page }) => {
  await page.goto('/settings/networks')
  await page.getByRole('button', { name: 'Change addresses of VPN' }).click()
  const dialog = page.getByRole('dialog')
  const field = dialog.getByRole('textbox', { name: 'Addresses' })
  await field.fill('10.8.0.0')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.getByText('At least one line is not a range.')).toBeVisible()
  await field.fill('10.8.0.0/24')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('10.8.0.0/24')).toBeVisible()

  await page.getByRole('button', { name: 'Change addresses of Home' }).click()
  await field.fill('10.0.0.0/24')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.getByText('You would shut yourself out with this.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('button', { name: 'What is allowed from there' }).last().click()
  const consoles = page.getByRole('switch', { name: 'Consoles of machines and containers, VPN' })
  await consoles.click()
  await expect(consoles).not.toBeChecked()
  await accessible(page)
})

test('an admin sees the rules of the networks but cannot change them', async ({ as, family }) => {
  const page = await as(family.luca)
  await page.goto('/settings/networks')
  await expect(page.getByText('Only owners change this')).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Sign-in through the VPN' })).toBeDisabled()
})

test('people sign in with an account from elsewhere', async ({ page, as, family }) => {
  const provider = await new FakeProvider(() => new Date()).start()
  const name = `Elsewhere ${provider.issuer.slice(-5)}`
  provider.person = { sub: name, name: `Berta ${provider.issuer.slice(-5)}` }
  try {
    await page.goto('/settings/providers')
    await page.getByRole('button', { name: 'Add provider' }).click()
    const sheet = page.getByRole('dialog', { name: 'Add provider' })
    await expect(sheet.getByLabel('Return address')).toHaveValue(`${family.address}/sign-in/back`)
    await sheet.getByLabel('Name', { exact: true }).fill(name)
    await sheet.getByLabel('Address of the provider').fill('http://localhost:1')
    await sheet.getByLabel('Client ID').fill(provider.clientId)
    await sheet.getByLabel('Client secret').fill(provider.secret)
    await accessible(page)
    await sheet.getByRole('button', { name: 'Test and save' }).click()
    await expect(sheet.getByText('It does not answer.')).toBeVisible()
    await sheet.getByLabel('Address of the provider').fill(provider.issuer)
    await sheet.getByRole('combobox', { name: 'People without an account here' }).click()
    await page.getByRole('option', { name: 'Guest' }).click()
    await sheet.getByRole('button', { name: 'Test and save' }).click()
    await expect(sheet).toBeHidden()
    await expect(page.getByText(provider.issuer)).toBeVisible()
    await accessible(page)

    const berta = await as(undefined)
    await berta.goto('/sign-in')
    await berta.getByRole('button', { name: `Sign in with ${name}` }).click()
    await expect(title(berta)).toHaveText('Everything is running.')
    await berta.goto('/settings/account')
    await expect(berta.getByText('Linked. You can sign in with it.')).toBeVisible()

    // Berta has nothing else to sign in with.
    await page.getByRole('button', { name: `Remove ${name}` }).click()
    const question = page.getByRole('dialog', { name: `Remove ${name}?` })
    await question.getByRole('button', { name: `Remove ${name}` }).click()
    await expect(
      page.getByRole('alert').getByText('For some people it is the only way in.'),
    ).toBeVisible()
    await expect(page.getByText(provider.issuer)).toBeVisible()

    // Somebody who has an account links theirs. This one belongs to Berta already.
    const lea = await family.add(family.marco, 'Lea')
    const theirs = await as(lea)
    await theirs.goto('/settings/account')
    await theirs.getByRole('button', { name: `Link ${name}` }).click()
    await expect(theirs.getByRole('alert')).toBeVisible()
    provider.person = { sub: `${name} Lea`, name: 'Lea' }
    await theirs.goto('/settings/account')
    await theirs.getByRole('button', { name: `Link ${name}` }).click()
    await expect(theirs.getByText('Linked. You can sign in with it.')).toBeVisible()
    await theirs.getByRole('button', { name: `Unlink ${name}` }).click()
    await expect(theirs.getByText('Not linked')).toBeVisible()
  } finally {
    provider.stop()
  }
})

test('the whole interface grows, and nothing leaves the window', async ({ page }) => {
  await page.goto('/settings/appearance')
  await expect(title(page)).toBeVisible()
  const height = () =>
    page
      .getByRole('group', { name: 'Interface size' })
      .getByRole('button', { name: '100%' })
      .evaluate((element) => element.getBoundingClientRect().height)
  const before = await height()
  await page.getByRole('button', { name: '125%' }).click()
  await expect.poll(async () => (await height()) / before).toBeCloseTo(1.25, 1)
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(over).toBeLessThanOrEqual(0)
  await accessible(page)
  await page.reload()
  await expect.poll(async () => (await height()) / before).toBeCloseTo(1.25, 1)
})

test('a look is saved under a name, offered to everyone and deleted', async ({
  page,
  as,
  family,
}) => {
  await page.goto('/settings/appearance')
  const looks = page.getByRole('group', { name: 'Looks' })
  await page.getByRole('button', { name: 'Green', exact: true }).click()
  await page.getByRole('button', { name: '110%' }).click()
  await page.getByRole('button', { name: 'Save this look' }).click()
  await page.getByRole('dialog').getByLabel('Name').fill('Meadow')
  await page.keyboard.press('Enter')
  const meadow = looks.getByRole('button', { name: 'Meadow' })
  await expect(meadow).toHaveAttribute('aria-pressed', 'true')
  await accessible(page)

  await looks.getByRole('button', { name: 'Cathedral' }).click()
  await expect(meadow).toHaveAttribute('aria-pressed', 'false')
  await meadow.click()
  await expect(page.locator('html')).toHaveAttribute('data-size', '110')

  const act = async (entry: string) => {
    await page.getByRole('button', { name: 'Look Meadow' }).click()
    await page.getByRole('menuitem', { name: entry }).click()
  }
  await act('Offer to everyone')
  const theirs = await as(family.anna)
  await theirs.goto('/settings/appearance')
  await expect(theirs.getByRole('group', { name: 'Looks' }).getByText('Meadow')).toBeVisible()
  await act('Offer no longer')
  await expect(theirs.getByRole('group', { name: 'Looks' }).getByText('Meadow')).toHaveCount(0)
  await act('Delete look')
  await expect(meadow).toHaveCount(0)
})

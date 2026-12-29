import { accessible, expect, test, title, type Page } from './test'

const rail = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' })
const places = (page: Page) =>
  rail(page)
    .locator('[data-tour="sidebar"] a')
    .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))

test('a right-click renames, changes the icon, hides and leads to the settings', async ({
  page,
}) => {
  await page.goto('/')
  const right = async (name: string, entry: string) => {
    await rail(page).getByRole('link', { name, exact: true }).click({ button: 'right' })
    await page.getByRole('menuitem', { name: entry, exact: true }).click()
  }
  await right('Jellyfin', 'Rename')
  const name = page.getByRole('dialog', { name: 'Rename Jellyfin' }).getByLabel('Name')
  await expect(name).toHaveValue('Jellyfin')
  await name.fill('Films')
  await page.keyboard.press('Enter')
  await expect(rail(page).getByRole('link', { name: 'Films' })).toBeVisible()
  // The same name everywhere, for this person.
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search' }).fill('films')
  await expect(page.getByRole('option', { name: /^Films/ }).first()).toBeVisible()
  await page.keyboard.press('Escape')

  await right('Films', 'Change icon')
  await accessible(page, '[role=dialog]')
  await page.getByRole('dialog').getByRole('button', { name: 'Play' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await right('Films', 'Hide')
  await expect(rail(page).getByRole('link', { name: 'Films' })).toHaveCount(0)
  await right('NGINX', 'Customise sidebar')
  await expect(title(page)).toHaveText('Sidebar')
  await page.getByRole('switch', { name: 'Show Media in the sidebar' }).click()
  await expect(rail(page).getByRole('link', { name: 'Films' })).toBeVisible()
})

test('own groups, pins and the order work by keyboard alone', async ({ page }) => {
  await page.goto('/settings/sidebar')
  await expect(title(page)).toHaveText('Sidebar')
  await accessible(page)

  const press = async (button: string, entry?: string) => {
    await page.getByRole('main').getByRole('button', { name: button, exact: true }).focus()
    await page.keyboard.press('Enter')
    if (!entry) return
    await page.getByRole('menuitem', { name: entry, exact: true }).focus()
    await page.keyboard.press('Enter')
  }
  await press('Add group')
  await page.getByRole('dialog').getByLabel('Name').fill('House')
  await page.keyboard.press('Enter')
  await expect(page.getByText('No app in it yet.')).toBeVisible()

  for (const app of ['Jellyfin', 'Paperless-ngx']) {
    await page.getByRole('combobox', { name: `Group of ${app}` }).focus()
    await page.keyboard.press('Enter')
    const list = page.getByRole('listbox', { name: `Group of ${app}` })
    await list.getByRole('option', { name: 'House' }).press('Enter')
    await expect(list).toHaveCount(0)
  }
  await expect.poll(() => places(page)).toEqual(['Home', 'Proxmox', 'NGINX', 'House', 'Add app'])

  await press('Actions for House', 'Move up')
  await expect.poll(() => places(page)).toEqual(['Home', 'Proxmox', 'House', 'NGINX', 'Add app'])
  await press('Actions for the app Jellyfin', 'Pin to the sidebar')
  await expect.poll(() => places(page)).toContain('Jellyfin')

  // The list beside the page holds what is in the group.
  await rail(page).getByRole('link', { name: 'House' }).click()
  // On a narrow screen it is closed at first.
  if (page.viewportSize()?.width === 1024) {
    await page.getByRole('button', { name: 'Show list' }).click()
  }
  const list = page.getByRole('complementary', { name: 'House' })
  await expect(list.getByRole('link', { name: 'Paperless-ngx' })).toBeVisible()

  await page.goto('/settings/sidebar')
  await press('Actions for House', 'Delete group')
  await expect
    .poll(async () => (await places(page)).filter((one) => one === 'Paperless-ngx'))
    .toEqual(['Paperless-ngx'])
  await page
    .getByRole('region', { name: 'Notifications' })
    .getByRole('button', { name: 'Undo' })
    .click()
  await expect.poll(() => places(page)).toContain('House')
  await press('Back to default')
  await expect
    .poll(() => places(page))
    .toEqual(['Home', 'Proxmox', 'NGINX', 'Paperless-ngx', 'Jellyfin', 'Add app'])
})

test('a guest cannot bring in an app they may not see', async ({ as, family }) => {
  const { apps } = await family.marco.client.get<{ apps: { id: string; name: string }[] }>('/apps')
  const hidden = apps.find(({ name }) => name === 'Proxmox')
  expect(hidden).toBeDefined()
  const id = hidden?.id ?? ''
  const page = await as(family.nina)
  await page.goto('/settings/appearance')
  const file = {
    app: 'let-there-be',
    version: 1,
    preferences: { railPins: [id], ownApps: { [id]: { name: 'Mine now' } }, accent: 'red' },
  }
  await page.getByLabel('Import', { exact: true }).setInputFiles({
    name: 'settings.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  })
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click()
  await expect(page.getByRole('button', { name: 'Red' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => places(page)).toEqual(['Home', 'Jellyfin'])
  await page.goto(`/a/${id}`)
  await expect(title(page)).not.toContainText(/Proxmox|Mine now/)
  await page.goto('/settings/sidebar')
  await expect(title(page)).toHaveText('Sidebar')
  await expect(page.getByRole('main')).not.toContainText(/Proxmox|Mine now/)
})

test('a page gets a place of its own, and leaves it again', async ({ page }) => {
  await page.goto('/settings/sidebar')
  await page.getByRole('button', { name: 'Pin page' }).click()
  await page.getByRole('menuitem', { name: 'Users' }).click()
  await expect.poll(() => places(page)).toContain('Users')
  await rail(page).getByRole('link', { name: 'Users' }).click()
  await expect(page).toHaveURL('/settings/users')
  await expect(rail(page).getByRole('link', { name: 'Users' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await rail(page).getByRole('link', { name: 'Users' }).click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Unpin' }).click()
  await expect.poll(() => places(page)).not.toContain('Users')
})

test('with names, a group shows its apps below it and keeps them after a reload', async ({
  page,
  family,
}) => {
  const { apps } = await family.marco.client.get<{ apps: { id: string; name: string }[] }>('/apps')
  const films = apps.find(({ name }) => name === 'Jellyfin')?.id ?? ''
  await family.marco.client.patch('/me/preferences', {
    railNames: true,
    ownApps: { [films]: { group: 'documents' } },
  })
  await page.goto('/')
  const button = rail(page).getByRole('button', { name: 'Apps in Documents' })
  const inside = rail(page).getByRole('group', { name: 'Documents' }).getByRole('link')
  await expect(inside).toHaveCount(0)
  await button.click()
  await expect(inside).toHaveText(['Paperless-ngx', 'Jellyfin'])
  await accessible(page)
  await page.reload()
  await inside.last().click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jellyfin')
  // Too low for everything: what is left over goes under More.
  await page.setViewportSize({ width: 1280, height: 620 })
  await expect(rail(page).getByRole('button', { name: 'More' })).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 900 })
  await button.click()
  await expect(inside).toHaveCount(0)
})

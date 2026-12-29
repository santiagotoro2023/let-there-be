import { accessible, expect, test, title, type Page } from './test.ts'

const list = (page: Page) => page.getByRole('main').getByRole('button', { name: /^Actions for/ })
const choose = async (page: Page, what: string) => {
  await list(page).last().click()
  await page.getByRole('menuitem', { name: what }).click()
}

test('a backup is made, restored and deleted, and everybody signs in again', async ({
  as,
  empty,
}, info) => {
  const zoe = await empty.setUp('Zoe')
  const page = await as(zoe)
  await page.goto('/settings/backup')
  await expect(title(page)).toHaveText('Backup')
  await expect(page.getByText('No backup yet')).toBeVisible()
  // The settings have more pages than fit into the list. In a narrow window it is closed.
  const open = page.getByRole('button', { name: 'Show list' })
  const wasClosed = await open.isVisible()
  if (wasClosed) await open.click()
  await expect(page.getByRole('link', { name: 'Backup', exact: true })).toBeInViewport({ ratio: 1 })
  if (wasClosed) await page.keyboard.press('Escape')
  await expect(page.getByText('The backups are on the same disk as the data')).toBeVisible()
  await accessible(page)
  await page.screenshot({ path: info.outputPath('none.png') })

  await page.getByRole('button', { name: 'Back up now' }).click()
  const sheet = page.getByRole('dialog', { name: 'Backup of Let There Be' })
  await expect(sheet.getByRole('listitem')).toHaveText([
    'Copy everything, done',
    'Read the copy and compare it, done',
    'Delete old backups, done',
  ])
  await accessible(page, '[role=dialog]')
  await page.screenshot({ path: info.outputPath('task.png') })
  await sheet.getByRole('button', { name: 'All tasks' }).click()
  await expect(page.getByRole('dialog', { name: 'Tasks' }).getByText('Done')).toBeVisible()
  await page.screenshot({ path: info.outputPath('tasks.png') })
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(1)
  await expect(page.getByText(/By hand, version/)).toBeVisible()

  await zoe.client.patch('/me/preferences', { accent: 'green' })
  await page.goto('/activity')
  await expect(page.getByRole('main').getByText('Backup begun')).toBeVisible()

  await page.goto('/settings/backup')
  await choose(page, 'Restore')
  const dialog = page.getByRole('dialog')
  const name = /^Go back to (.+)\?$/.exec(
    await dialog.getByRole('heading').first().innerText(),
  )?.[1]
  const restore = dialog.getByRole('button', { name: 'Restore' })
  await expect(restore).toBeDisabled()
  await accessible(page, '[role=dialog]')
  await page.screenshot({ path: info.outputPath('restore.png') })
  await dialog.getByRole('textbox').fill(name ?? '')
  await restore.click()
  // The session was not in the backup, on purpose: a stolen backup opens nothing.
  await expect(page).toHaveURL('/sign-in', { timeout: 20_000 })
  await expect(title(page)).toHaveText('Sign in')
})

test('only the name deletes a backup, and an admin restores nothing', async ({ as, empty }) => {
  const zoe = await empty.setUp('Zoe')
  const tim = await empty.add(zoe, 'Tim', { roleId: 'admin', app: true })
  await zoe.client.post('/backups')
  const page = await as(tim)
  await page.goto('/settings/backup')
  await expect(list(page)).toHaveCount(1)
  await list(page).click()
  await expect(page.getByRole('menuitem')).toHaveText(['Delete backup'])
  await page.getByRole('menuitem').click()
  const dialog = page.getByRole('dialog')
  const remove = dialog.getByRole('button', { name: 'Delete backup' })
  await dialog.getByRole('textbox').fill('something')
  await expect(remove).toBeDisabled()
  const heading = await dialog.getByRole('heading').first().innerText()
  await dialog.getByRole('textbox').fill(/of (.+)\?$/.exec(heading)?.[1] ?? '')
  await remove.click()
  await expect(page.getByText('No backup yet')).toBeVisible()
})

test('the status bar shows what runs, also when nothing does', async ({ page, as, family }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'No running tasks' }).click()
  await expect(page.getByRole('dialog', { name: 'Tasks' })).toBeVisible()
  await accessible(page, '[role=dialog]')
  const anna = await as(family.anna)
  await anna.goto('/settings/backup')
  await expect(title(anna)).toHaveText('Not found')
})

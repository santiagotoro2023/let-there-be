import { readFileSync } from 'node:fs'
import { accessible, expect, test, title, type Page } from './test'

const accentNow = (page: Page) =>
  page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'))

test('what somebody arranges is there on their other computer, and nowhere else', async ({
  as,
  family,
}) => {
  const selma = await family.add(family.marco, 'Selma')
  const first = await as(selma)
  await first.goto('/settings/appearance')
  const other = await as(selma)
  await other.goto('/')
  await expect(title(other)).toBeVisible()
  const before = await accentNow(other)

  await first.getByRole('button', { name: 'Cyan' }).click()
  // Without a reload.
  await expect.poll(() => accentNow(other)).not.toBe(before)
  await first.getByRole('button', { name: 'Deutsch' }).click()
  await expect(other.locator('html')).toHaveAttribute('lang', 'de-CH')

  await other.getByRole('button', { name: 'Anpassen' }).click()
  await other.getByRole('button', { name: 'Aktionen für Zuletzt passiert' }).click()
  await other.getByRole('menuitem', { name: 'Entfernen' }).click()
  await other.getByRole('button', { name: 'Fertig' }).click()
  await first.goto('/')
  await expect(first.getByRole('heading', { name: 'Lieblings-Apps' })).toBeVisible()
  await expect(first.getByRole('heading', { name: 'Zuletzt passiert' })).toBeHidden()

  const anna = await as(family.anna)
  await anna.goto('/')
  await expect(title(anna)).toBeVisible()
  expect(await accentNow(anna)).toBe(before)
})

test('admins set what everybody begins with, and can fix it', async ({ as, page, family }) => {
  const hugo = await family.add(family.marco, 'Hugo')
  await page.goto('/settings/appearance')
  await page.getByRole('button', { name: 'Compact', exact: true }).click()
  await page.goto('/settings/defaults')
  await expect(title(page)).toHaveText('Defaults for everyone')
  await accessible(page)
  await page.getByRole('button', { name: 'Use mine: Compact' }).click()
  await page.getByRole('switch', { name: 'Fix Density for everyone' }).click()

  const his = await as(hugo)
  await his.goto('/settings/appearance')
  await expect(his.locator('html')).toHaveAttribute('data-density', 'compact')
  await expect(his.getByText('An admin has fixed this for everyone.')).toBeVisible()
  await expect(his.getByRole('button', { name: 'Compact', exact: true })).toBeHidden()
  await his.goto('/settings/defaults')
  await expect(his.getByText('Defaults for everyone')).toBeHidden()

  await page.getByRole('switch', { name: 'Fix Density for everyone' }).click()
  await page.getByRole('button', { name: 'Reset Density to default' }).click()
})

test('settings go into a file and come back in another installation', async ({
  as,
  empty,
  family,
}, info) => {
  const ugo = await family.add(family.marco, 'Ugo')
  const page = await as(ugo)
  await page.goto('/settings/appearance')
  await page.getByRole('button', { name: 'Green' }).click()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export' }).click()
  const file = info.outputPath('settings.json')
  await (await download).saveAs(file)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
    ...{ app: 'let-there-be', version: 1, preferences: { accent: 'green' } },
  })

  const there = await as(await empty.setUp('Zoe'))
  await there.goto('/settings/appearance')
  await there.getByLabel('Import', { exact: true }).setInputFiles(file)
  const sheet = there.getByRole('dialog', { name: 'Import settings' })
  await expect(sheet).toContainText('From Violet to Green')
  await accessible(there, '[role=dialog]')
  await sheet.getByRole('button', { name: 'Import' }).click()
  await expect(there.getByRole('button', { name: 'Green' })).toHaveAttribute('aria-pressed', 'true')

  await there.getByRole('main').getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(there.getByRole('button', { name: 'Violet' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await there.getByLabel('Import', { exact: true }).setInputFiles({
    ...{ name: 'holiday.json', mimeType: 'application/json', buffer: Buffer.from('{}') },
  })
  await expect(there.getByRole('alert')).toContainText('This file holds no settings')
})

test('a colour of one’s own can be typed, and half a colour changes nothing', async ({ page }) => {
  await page.goto('/settings/appearance')
  const code = page.getByRole('textbox', { name: 'Own colour as a code' })
  const before = await accentNow(page)
  await code.fill('#2f8')
  expect(await accentNow(page)).toBe(before)
  await code.fill('2F8F6B')
  await expect.poll(() => accentNow(page)).not.toBe(before)
  await code.press('Tab')
  await expect(code).toHaveValue('#2f8f6b')
  await page.reload()
  await expect(code).toHaveValue('#2f8f6b')
})

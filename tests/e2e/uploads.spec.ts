import sharp from 'sharp'
import { accessible, expect, test, title } from './test.ts'

/** A bright photo, so that what lies on it is really tested. */
const photo = () =>
  sharp({ create: { width: 640, height: 400, channels: 3, background: '#fff0c0' } })
    .jpeg()
    .toBuffer()

test('a background of one’s own: uploaded, kept and deleted', async ({ page }) => {
  await page.goto('/settings/appearance')
  await expect(title(page)).toBeVisible()
  const input = page.locator('input[type=file][accept*=avif]')
  await input.setInputFiles({
    ...{ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture') },
  })
  const notes = page.getByRole('region', { name: 'Notifications' })
  await expect(notes.getByText('This file cannot be used.')).toBeVisible()
  // What is urgent is read out on its own. Its box is hidden from readers until it has the focus.
  await notes.getByRole('button', { includeHidden: true }).click()

  await input.setInputFiles({
    ...{ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: await photo() },
  })
  const own = page.getByRole('button', { name: 'Own picture 1' })
  await expect(own).toHaveAttribute('aria-pressed', 'true')
  await accessible(page)
  await page.reload()
  await expect(own).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: 'Statue' }).last().click()
  await expect(own).toHaveAttribute('aria-pressed', 'false')
  await own.click()
  await page.getByRole('button', { name: 'Delete picture' }).click()
  await expect(own).toHaveCount(0)
})

test('an app gets another icon, and its logo back', async ({ page }) => {
  await page.goto('/settings/sidebar')
  const change = async () => {
    await page.getByRole('button', { name: 'Actions for the app Jellyfin' }).click()
    await page.getByRole('menuitem', { name: 'Change icon' }).click()
    return page.getByRole('dialog', { name: 'Icon for Jellyfin' })
  }
  const dialog = await change()
  await expect(dialog.getByRole('button', { name: 'Its logo' })).toHaveAttribute(
    ...(['aria-pressed', 'true'] as const),
  )
  await accessible(page, '[role=dialog]')
  await dialog.locator('input[type=file]').setInputFiles({
    ...{ name: 'icon.jpg', mimeType: 'image/jpeg', buffer: await photo() },
  })
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('main').locator('img[src^="/api/uploads/"]')).toHaveCount(1)
  await (await change()).getByRole('button', { name: 'Its logo' }).click()
  await expect(page.locator('img[src^="/api/uploads/"]')).toHaveCount(0)
})

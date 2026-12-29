import { accessible, expect, test, title } from './test.ts'

test('a text of the app says what somebody wants, in one language, until it goes back', async ({
  page,
}) => {
  await page.goto('/settings/appearance')
  await page.getByRole('button', { name: 'Expert' }).click()
  await page.getByRole('link', { name: 'Texts of the app' }).click()
  await expect(title(page)).toHaveText('Texts of the app')
  await expect(page.getByText('No own texts yet')).toBeVisible()
  await accessible(page)

  const field = page.getByRole('searchbox', { name: 'Search for a text' })
  await field.fill('shell.navigation')
  await page.getByRole('button', { name: 'Change Main navigation' }).click()
  await accessible(page, '[role=dialog]')
  await page.getByRole('dialog').getByLabel('Your text').fill('Where to')
  await page.getByRole('button', { name: 'Use this text' }).click()
  const rail = page.getByRole('navigation', { name: 'Where to' })
  await expect(rail).toBeVisible()
  await page.reload()
  await expect(rail).toBeVisible()

  // The other language keeps its own.
  await page.goto('/settings/appearance')
  await page.getByRole('button', { name: 'Deutsch' }).click()
  await expect(title(page)).toHaveText('Darstellung')
  await expect(rail).toHaveCount(0)
  await page.getByRole('button', { name: 'English' }).click()
  await expect(rail).toBeVisible()

  await page.goto('/settings/words')
  await page.getByRole('button', { name: 'Reset Main navigation to default' }).click()
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  await expect(page.getByText('No own texts yet')).toBeVisible()
})

test('a text cannot lose what the app fills in, also not through a file', async ({
  page,
  family,
}) => {
  await page.goto('/settings/words')
  await page.getByRole('searchbox', { name: 'Search for a text' }).fill('shell.unfold')
  await page.getByRole('button', { name: /^Change/ }).click()
  await page.getByRole('dialog').getByLabel('Your text').fill('Apps')
  await expect(page.getByText('The text needs exactly this: {{name}}')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Use this text' })).toBeDisabled()

  await family.marco.client.patch('/me/preferences', {
    words: { en: { 'settings.pages.words': '$t(settings.pages.words)', 'shell.unfold': 'Apps' } },
  })
  await page.goto('/settings/words')
  await expect(title(page)).toHaveText('Texts of the app')
  await expect(page.getByText('No own texts yet')).toBeVisible()
})

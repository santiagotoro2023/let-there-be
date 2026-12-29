import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const title = (page: Page) => page.getByRole('heading', { level: 1 })
async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
}

for (const path of [
  '/a/nginx',
  '/a/nginx/site/films.example.ch',
  '/a/paperless',
  '/a/paperless/document/241?view=inbox',
  '/a/ollama',
  '/a/ollama/chat/backup',
]) {
  test(`${path} has no accessibility violations`, async ({ page }) => {
    await page.goto(path)
    await expect(title(page)).toBeVisible()
    await accessible(page)
  })
}

async function changeTarget(page: Page, target: string) {
  await page.goto('/a/nginx/site/films.example.ch')
  await page.getByRole('main').getByRole('button', { name: 'Change', exact: true }).click()
  await page.getByRole('textbox', { name: 'Target' }).fill(target)
  await page.getByRole('button', { name: 'Show difference' }).click()
}

test('a date is written in the format of the chosen language', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('let-there-be.preferences', JSON.stringify({ language: 'de' }))
  })
  await page.goto('/a/paperless/document/241?view=inbox')
  const field = page.getByRole('textbox', { name: 'Datum' })
  await expect(field).toHaveValue('21.12.2026')
  await field.fill('31.2.2026')
  await field.press('Tab')
  await expect(page.getByText('Das ist kein Datum. Schreib es wie 31.12.2026.')).toBeVisible()
  await field.fill('3.2.26')
  await field.press('Tab')
  await expect(field).toHaveValue('03.02.2026')
})

test('a change shows its difference, counts down on every page and can be kept', async ({
  page,
}) => {
  await changeTarget(page, '10.0.0.21')
  const difference = page.getByRole('region', { name: 'Difference' })
  await expect(difference.getByRole('row', { name: /Removed.*10\.0\.0\.20:8096/ })).toBeVisible()
  await expect(difference.getByRole('row', { name: /Added.*10\.0\.0\.21:8096/ })).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Apply' }).click()
  const countdown = page.getByRole('alertdialog', { name: 'Keep this change?' })
  await expect(countdown).toBeVisible()
  await accessible(page)

  // No second change while the first one waits: its way back would be lost.
  await page.keyboard.press('Alt+n')
  await expect(
    page.getByRole('alert').getByText('films.example.ch still waits for your answer'),
  ).toBeVisible()

  await page.getByRole('link', { name: 'Home', exact: true }).first().click()
  await expect(page).toHaveURL('/')
  await countdown.getByRole('button', { name: 'Keep change' }).click()
  await expect(countdown).toBeHidden()
  await expect(page).toHaveURL('/')
})

test('without an answer, the change rolls back by itself', async ({ page }) => {
  await page.clock.install()
  await changeTarget(page, '10.0.0.21')
  await page.clock.runFor(2000)
  await page.getByRole('button', { name: 'Apply' }).click()
  await page.clock.runFor(2000)
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.clock.runFor(60_000)
  await expect(page.getByRole('alertdialog')).toBeHidden()
  await expect(title(page)).toHaveText('The change was rolled back.')
  await page.getByRole('main').getByRole('link', { name: 'All sites' }).click()
  await expect(page.getByRole('row', { name: /films.*10\.0\.0\.20:8096/ })).toBeVisible()
})

test('a refused change applies nothing and can be corrected', async ({ page }) => {
  await changeTarget(page, 'films.invalid')
  await expect(title(page)).toHaveText('NGINX rejected the change.')
  await expect(page.getByRole('button', { name: 'Apply' })).toBeHidden()
  await page.getByRole('button', { name: 'Correct the change' }).click()
  await expect(page.getByRole('textbox', { name: 'Target' })).toHaveValue('films.invalid')
  await page.getByRole('textbox', { name: 'Target' }).fill('10.0.0.22')
  await page.getByRole('button', { name: 'Show difference' }).click()
  await expect(page.getByText('NGINX accepts the change.')).toBeVisible()
})

test('works through the inbox by keyboard and saves the field on the way', async ({ page }) => {
  await page.goto('/a/paperless/document/241?view=inbox')
  await expect(title(page)).toHaveText('Stromrechnung Dezember')
  await page.keyboard.press('j')
  await expect(title(page)).toHaveText('Scan 2026-12-18')
  await page.getByRole('textbox', { name: 'Title' }).fill('Elternversammlung')
  await page.keyboard.press('Control+Enter')
  await expect(title(page)).toHaveText('Quittung Velowerkstatt')
  // On a narrow screen the list is closed until asked for.
  const openList = async () => {
    const button = page.getByRole('button', { name: 'Show list' })
    if (await button.isVisible()) await button.click()
  }
  await openList()
  await page.getByRole('link', { name: /All documents/ }).click()
  await expect(page.getByRole('row', { name: /Elternversammlung/ })).toBeVisible()
  await openList()
  await page.getByRole('link', { name: /Inbox/ }).click()
  await expect(page.getByRole('row', { name: /Quittung/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /Elternversammlung/ })).toBeHidden()
})

test('a field shows a tick, can be undone, and the trash asks first', async ({ page }) => {
  await page.goto('/a/paperless/document/241?view=inbox')
  const sender = page.getByRole('textbox', { name: 'Sender' })
  await sender.fill('Stadtwerke')
  await sender.press('Tab')
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(sender).toHaveValue('Stadtwerke Musterwil')

  await page.getByRole('button', { name: 'Move to trash' }).click()
  const dialog = page.getByRole('dialog', { name: 'Move Stromrechnung Dezember to the trash?' })
  await accessible(page)
  await dialog.getByRole('button', { name: 'Move to trash' }).click()
  await expect(title(page)).toHaveText('Scan 2026-12-18')
})

test('asks a model, stops the answer and starts a new chat', async ({ page }) => {
  await page.goto('/a/ollama')
  await page.getByRole('textbox', { name: 'Message' }).fill('What is a reverse proxy?')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('What is a reverse proxy?')
  await page.getByRole('button', { name: 'Stop answer' }).click()
  await expect(page.getByRole('button', { name: 'Stop answer' })).toBeHidden()
  await page.keyboard.press('Alt+n')
  await expect(title(page)).toHaveText('New chat')
})

test('the helper knows the page and only acts after a click', async ({ page }) => {
  await page.goto('/a/proxmox/vm/102')
  await expect(title(page)).toHaveText('apps-01')
  await page.keyboard.press('Control+j')
  const helper = page.getByRole('complementary', { name: 'Helper' })
  await expect(helper.getByText('This page: VM apps-01')).toBeVisible()
  await helper.getByRole('button', { name: 'Why is apps-01 slow?' }).click()
  const proposal = helper.getByRole('group', { name: 'Restart apps-01?' })
  await expect(proposal).toBeVisible()
  await accessible(page)
  await expect(page.getByText('apps-01 restarted')).toBeHidden()
  await proposal.getByRole('button', { name: 'Restart' }).click()
  await expect(page.getByText('apps-01 restarted')).toBeVisible()
  await page.keyboard.press('Control+j')
  await expect(helper).toBeHidden()
})

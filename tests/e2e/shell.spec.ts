import AxeBuilder from '@axe-core/playwright'
import { expect, test, title, type Page } from './test.ts'

/** Fails on anything the browser complains about. */
function quietConsole(page: Page): string[] {
  const complaints: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') complaints.push(message.text())
  })
  page.on('pageerror', (error) => complaints.push(error.message))
  return complaints
}

const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1280
const panel = (page: Page) => page.getByRole('complementary', { name: 'Gallery' })

test.beforeEach(async ({ page }) => {
  await page.goto('/dev/gallery')
  await expect(page.getByRole('heading', { level: 1, name: 'Gallery' })).toBeVisible()
})

test('no accessibility violations and a quiet console', async ({ page }) => {
  const complaints = quietConsole(page)
  await page.reload()
  for (const tab of ['Controls', 'Content', 'Data']) {
    await page.getByRole('tab', { name: tab }).click()
    await page.waitForTimeout(300)
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
  }
  // Firefox: a font that was still on its way when the page was left, and a hint about speed. WebKit: advice about something
  // that this app does not use.
  const harmless =
    /download failed.*status=2152398850|crossOriginIsolated is false|scroll-linked positioning effect/
  expect(complaints.filter((one) => !harmless.test(one))).toEqual([])
})

test('Ctrl B hides and shows the list', async ({ page }) => {
  await expect(panel(page)).toBeVisible({ visible: wide(page) })
  await page.keyboard.press('Control+b')
  await expect(panel(page)).toBeVisible({ visible: !wide(page) })
  await page.keyboard.press('Control+b')
  await expect(panel(page)).toBeVisible({ visible: wide(page) })
})

test('the list keeps its width after a reload', async ({ page }) => {
  test.skip(!wide(page), 'the list is closed after a reload')
  const seam = page.getByRole('separator', { name: 'Width of the list' })
  await seam.focus()
  await page.keyboard.press('ArrowRight')
  await expect(seam).toHaveAttribute('aria-valuenow', '356')
  await page.reload()
  await expect(seam).toHaveAttribute('aria-valuenow', '356')
  expect((await panel(page).boundingBox())?.width).toBe(356)
})

test('the narrow list closes with Escape', async ({ page }) => {
  test.skip(wide(page), 'only below 1280px')
  await page.getByRole('button', { name: 'Show list' }).click()
  await expect(panel(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel(page)).toBeHidden()
})

test('the narrow list closes when something is chosen in it', async ({ page }) => {
  test.skip(wide(page), 'only below 1280px')
  await page.goto('/settings/backup')
  const open = page.getByRole('button', { name: 'Show list' })
  await open.click()
  await page.getByRole('link', { name: 'Appearance', exact: true }).press('Enter')
  await expect(title(page)).toHaveText('Appearance')
  // Nothing lies over the page, and the keyboard is where it was.
  await expect(open).toBeFocused()
})

test('what has no room in the rail is under More', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 })
  const rail = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(rail.getByRole('button', { name: 'Add app' })).toBeHidden()
  await rail.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('menuitem', { name: 'Add app' })).toBeVisible()
  const { bottom, height } = await rail.evaluate((element) => ({
    bottom: element.lastElementChild?.getBoundingClientRect().bottom ?? 0,
    height: window.innerHeight,
  }))
  expect(bottom).toBeLessThanOrEqual(height)
})

test('a dialog holds the focus and gives it back', async ({ page }) => {
  await page.getByRole('tab', { name: 'Content' }).click()
  const opener = page.getByRole('button', { name: 'Ask', exact: true })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: 'Shut down web-01?' })
  await expect(dialog).toBeVisible()
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
})

test('success leaves by itself, a failure stays', async ({ page }) => {
  await page.clock.install()
  await page.getByRole('tab', { name: 'Content' }).click()
  await page.getByRole('button', { name: 'It worked' }).click()
  await page.getByRole('button', { name: 'It failed' }).click()
  const done = page.getByRole('dialog').filter({ hasText: 'VM stopped' })
  const failed = page.locator('[data-type="error"]').filter({ hasText: 'did not stop' }).first()
  await expect(done).toBeVisible()
  // Leaves the buttons and the toasts: a pointer on a toast holds it.
  await page.mouse.move(400, 300)
  await page.clock.runFor(6000)
  await expect(done).toBeHidden()
  await expect(failed).toBeVisible()
})

test('text in a card starts below the page title', async ({ page }) => {
  await page.getByRole('tab', { name: 'Content' }).click()
  const title = await page.getByRole('heading', { level: 1 }).boundingBox()
  const row = await page.getByText('Grain', { exact: true }).first().boundingBox()
  expect(row?.x).toBeCloseTo(title?.x ?? 0, 0)
})

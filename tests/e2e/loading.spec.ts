import { expect, test, title } from './test.ts'

test('a page still comes when its files get lost on the way', async ({ page }) => {
  const asked: string[] = []
  await page.route(/\/assets\/ActivityPage-[^/]+\.(js|css)$/, (route) => {
    const url = route.request().url()
    asked.push(url)
    // As if the network had changed just then.
    return asked.filter((one) => one === url).length === 1 ? route.abort() : route.continue()
  })
  await page.goto('/activity')
  await expect(title(page)).toHaveText('Activity')
  const [script, style] = ['.js', '.css'].map((end) => asked.filter((one) => one.endsWith(end)))
  expect(script?.length).toBeGreaterThan(1)
  expect(style?.length).toBeGreaterThan(1)
  // Not only the page: it also has to look like itself.
  const styles = await page.evaluate(() =>
    [...document.styleSheets].map(({ href }) => href ?? '').join(' '),
  )
  expect(styles).toContain('/assets/ActivityPage-')
})

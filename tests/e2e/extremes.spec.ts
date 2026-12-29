import { categoryIds } from '../../packages/shared/src/index.ts'
import { connect } from '../house.ts'
import { accessible, expect, test, title, type Page } from './test.ts'

const pages = ['/', '/apps', '/settings/sidebar', '/settings/appearance']
const rail = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' })

/** Nothing sticks out of the window, and the sidebar ends where the window ends. */
async function fits(page: Page): Promise<void> {
  await expect(title(page)).toBeVisible()
  // While it is being built, a page may be higher for a moment. What counts is how it stays.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement
        return { over: scrollWidth - clientWidth, below: scrollHeight - clientHeight }
      }),
    )
    .toEqual({ over: 0, below: 0 })
  const last = await rail(page).getByRole('link').last().boundingBox()
  expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0)
}

test('80 apps and 40 widgets have room, and so has nothing at all', async ({
  as,
  empty,
  neighbour,
}, info) => {
  test.slow()
  const zoe = await empty.setUp('Zoe')
  const page = await as(zoe)
  await page.goto('/')
  await expect(page.getByText('No apps yet')).toBeVisible()
  await fits(page)
  await accessible(page)
  const apps = [await connect(zoe, { name: 'App 0', address: neighbour.at('app-0') })]
  await zoe.client.patch('/me/preferences', { widgets: [] })
  await expect(page.getByText('This page is empty')).toBeVisible()
  await fits(page)
  await accessible(page)
  await page.screenshot({ path: info.outputPath('nothing.png') })

  for (let index = 1; index < 80; index += 1) {
    const name =
      index % 9 === 0
        ? `Documents of the whole neighbourhood association ${String(index)}`
        : `App ${String(index)}`
    const category = categoryIds[index % categoryIds.length] ?? 'other'
    apps.push(await connect(zoe, { name, category, address: neighbour.at(`app-${String(index)}`) }))
  }
  const note = 'A line that somebody has written down, with a_word_that_never_ends_'.repeat(6)
  await zoe.client.patch('/me/preferences', {
    railPins: apps.slice(0, 12),
    railOpen: [...categoryIds],
    widgets: [
      ...['attention', 'favourites', 'running', 'recent'].map((id) => ({
        id,
        size: { w: 2, h: 2 },
      })),
      ...Array.from({ length: 36 }, (_, index) => ({
        id: `note:n${String(index)}`,
        size: { w: index % 3 === 0 ? 4 : 2, h: index % 3 === 0 ? 1 : 2 },
        settings: { text: note },
      })),
    ],
  })
  for (const railNames of [false, true]) {
    await zoe.client.patch('/me/preferences', { railNames })
    for (const path of pages) {
      await page.goto(path)
      await fits(page)
      await expect(rail(page).getByRole('button', { name: 'More' })).toBeVisible()
      const name = `${railNames ? 'names' : 'icons'}${path.replaceAll('/', '-')}.png`
      await page.screenshot({ path: info.outputPath(name) })
    }
  }
  await accessible(page)
  await page.goto('/apps')
  await expect(page.getByRole('heading', { name: /^Machines/ })).toBeVisible()
  await page.getByRole('searchbox').fill('app-77')
  await expect(page.getByRole('main').getByRole('link', { name: /App 77/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Machines/ })).toHaveCount(0)
  await page.getByRole('searchbox').fill('nowhere')
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(page.getByRole('heading', { name: /^Machines/ })).toBeVisible()
  await accessible(page)

  // What has no room is one menu away, and that menu fits too.
  await rail(page).getByRole('button', { name: 'More' }).click()
  const entry = page.getByRole('menuitem').last()
  await entry.scrollIntoViewIfNeeded()
  await expect(entry).toBeInViewport()
  await page.screenshot({ path: info.outputPath('more.png') })
  await page.keyboard.press('Escape')

  await page.goto('/')
  await page.getByRole('button', { name: 'Customise', exact: true }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search' }).fill('app 7')
  await expect(page.getByRole('option').first()).toContainText('App 7')
})

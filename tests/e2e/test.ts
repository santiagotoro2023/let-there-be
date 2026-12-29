import AxeBuilder from '@axe-core/playwright'
import {
  test as base,
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test'
import type { Me } from '../../packages/shared/src/index.ts'
import { openNeighbour, type Neighbour } from '../neighbour.ts'
import { openFamily, openHouse, type Family, type House, type Resident } from '../house.ts'

interface Extras {
  /** Opens a page as somebody else, in a browser of their own, at their server. */
  as: (who: Resident | undefined) => Promise<Page>
  /** A server on its first day. */
  empty: House
  /** Apps that run somewhere else. */
  neighbour: Neighbour
}

async function arrangeAsNew({ client }: Resident): Promise<void> {
  const { me } = await client.get<{ me: Me }>('/session')
  const own = Object.keys(me.preferences.own)
  if (own.length === 0 && me.language === 'en') return
  const none = Object.fromEntries(own.map((key) => [key, null]))
  await client.patch('/me/preferences', { ...none, language: 'en' })
}

/** Every test starts signed in as Marco, the owner, at a real server that its worker shares. */
export const test = base.extend<
  Extras & { tidy: undefined; blocked: undefined },
  { family: Family }
>({
  family: [
    // eslint-disable-next-line no-empty-pattern -- Playwright wants to see which fixtures it needs
    async ({}, use) => {
      const family = await openFamily()
      await use(family)
      await family.close()
    },
    { scope: 'worker' },
  ],
  /** What a test arranges for one of the family is not there for the next test. */
  tidy: [
    async ({ family: { marco, luca, anna, nina } }, use) => {
      await use(undefined)
      await Promise.all([marco, luca, anna, nina].map(arrangeAsNew))
    },
    { auto: true },
  ],
  /** Our own security policy must never block something of ours. No page says so by itself. */
  blocked: [
    async ({ browser, browserName }, use) => {
      const complaints: string[] = []
      const watch = (context: BrowserContext) => {
        context.on('console', (message) => {
          const text = message.text()
          // Which frames are allowed came with the page. That one is refused after an app was added
          // is how the page notices that it has to load itself once more (`EmbeddedApp.tsx`).
          if (/content.security.policy/i.test(text) && !text.includes('frame-src')) {
            complaints.push(text)
          }
        })
      }
      browser.contexts().forEach(watch)
      browser.on('context', watch)
      await use(undefined)
      browser.off('context', watch)
      // To take a picture in WebKit, Playwright puts in a style of its own, which is refused.
      if (browserName !== 'webkit') expect(complaints).toEqual([])
    },
    { auto: true },
  ],
  // eslint-disable-next-line no-empty-pattern -- as above
  empty: async ({}, use) => {
    const house = await openHouse()
    await use(house)
    await house.close()
  },
  // eslint-disable-next-line no-empty-pattern -- as above
  neighbour: async ({}, use) => {
    const neighbour = await openNeighbour()
    await use(neighbour)
    neighbour.close()
  },
  baseURL: async ({ family }, use) => {
    await use(family.address)
  },
  storageState: async ({ family }, use) => {
    await use(family.marco.client.state())
  },
  as: async ({ browser, family, viewport }, use) => {
    const opened: Awaited<ReturnType<Browser['newContext']>>[] = []
    await use(async (who) => {
      const context = await browser.newContext({
        baseURL: who?.client.address ?? family.address,
        viewport,
        storageState: who?.client.state() ?? { cookies: [], origins: [] },
      })
      opened.push(context)
      return context.newPage()
    })
    await Promise.all(opened.map((context) => context.close()))
  },
})
export { expect, type Page }

interface Point {
  x: number
  y: number
}

/** Drags as a hand does: it sees that the thing hangs on the pointer, and lets go where it stops. */
export async function drag(page: Page, from: Point, to: Point): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y + 20, { steps: 4 })
  await expect(page.locator('[data-dnd-dragging]')).toBeVisible()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  await page.waitForTimeout(150)
  await page.mouse.move(to.x + 1, to.y)
  await page.waitForTimeout(150)
  await page.mouse.up()
  await expect(page.locator('[data-dnd-dragging]')).toHaveCount(0)
}

export const title = (page: Page) => page.getByRole('heading', { level: 1 })

/** No violations of WCAG that a program can find, on the page or in one part of it. */
export async function accessible(page: Page, part?: string): Promise<void> {
  // The page asks the server who is there before it shows anything.
  // Not by its role: behind an open dialog nothing else has one.
  await expect(page.locator('h1').first()).toBeVisible()
  // A menu that is fading away is not part of the page any more, and it has to be gone at once.
  await expect(page.locator('[data-ending-style]')).toHaveCount(0)
  const builder = new AxeBuilder({ page })
  const { violations } = await (part ? builder.include(part) : builder).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
}

/** On a small screen the list of an app is folded away. */
export async function showList(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 0) >= 1280) return
  await expect(title(page)).toBeVisible()
  const button = page.getByRole('button', { name: 'Show list' })
  // It may still be open from before.
  if (await button.isVisible()) await button.click()
}

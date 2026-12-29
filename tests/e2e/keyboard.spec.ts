import { accessible, expect, test, title, type Page } from './test.ts'

interface Walk {
  steps: number
  /** What a mouse can press and Tab does not reach. */
  missed: string[]
  /** What has the focus without showing it. */
  unseen: string[]
}

/** Goes through the whole page with Tab, until it begins again. */
async function walk(page: Page): Promise<Walk> {
  await page.evaluate(() => {
    const reached = new Set<Element>()
    const unseen = new Set<string>()
    const describe = (one: Element) => {
      const name = one.getAttribute('aria-label') ?? one.textContent
      return `${one.tagName.toLowerCase()}[${one.getAttribute('role') ?? ''}] ${name.trim().slice(0, 60)}`
    }
    const canBePressed =
      'a[href], button, input, select, textarea, summary, [contenteditable=true], ' +
      '[role=button], [role=link], [role=switch], [role=checkbox], [role=radio], [role=slider], ' +
      '[role=combobox], [role=option], [role=tab], [role=separator][tabindex]'
    // In these one stop is enough, and the arrow keys do the rest.
    const oneStop =
      '[role=radiogroup], [role=listbox], [role=grid], [role=toolbar], [role=tablist], [role=menu]'
    const isThere = (one: Element) =>
      one.checkVisibility({ visibilityProperty: true }) &&
      one.getBoundingClientRect().width > 1 &&
      !one.closest('[inert], [aria-hidden=true]') &&
      !one.matches(':disabled, [aria-disabled=true]')
    const isDrawn = (one: Element) => {
      for (let part: Element | null = one; part; part = part.parentElement) {
        if (getComputedStyle(part).opacity === '0') return false
      }
      return [undefined, '::before', '::after'].some((pseudo) => {
        const { outlineStyle, outlineWidth } = getComputedStyle(one, pseudo)
        return outlineStyle !== 'none' && outlineWidth !== '0px'
      })
    }
    /** The ring may be around the word or the picture inside, or around the frame of a field. */
    const shows = (one: Element) =>
      [one, one.parentElement, one.parentElement?.parentElement, ...one.querySelectorAll('*')].some(
        (part) => part && isDrawn(part),
      )
    /** Choices side by side: one stop, and the arrow keys go from one to the next. */
    const choices = () =>
      [...document.querySelectorAll('[role=group]')].filter(
        (group) => isThere(group) && group.querySelector('button[tabindex="-1"]'),
      )
    Object.assign(window, {
      /** Notes where the focus is. False once the walk is over. */
      noteFocus: () => {
        const one = document.activeElement
        if (!one || one === document.body || reached.has(one)) return false
        reached.add(one)
        if (one.checkVisibility() && !shows(one)) unseen.add(describe(one))
        return true
      },
      /** Goes to the stop of this group, and says how many choices there are. */
      enterChoices: (index: number) => {
        const group = choices()[index]
        group?.querySelector<HTMLElement>('button[tabindex="0"]')?.focus()
        return group?.querySelectorAll('button').length
      },
      endOfWalk: () => {
        const missed = [...document.querySelectorAll(canBePressed)].filter((one) => {
          if (!isThere(one) || reached.has(one)) return false
          const group = one.closest(oneStop)
          return !(group && [...reached].some((other) => group.contains(other)))
        })
        return { steps: reached.size, missed: missed.map(describe), unseen: [...unseen] }
      },
    })
    ;(document.activeElement as HTMLElement | null)?.blur()
  })
  type Marked = Window & {
    noteFocus: () => boolean
    enterChoices: (index: number) => number | undefined
    endOfWalk: () => Walk
  }
  for (let step = 0; step < 400; step += 1) {
    await page.keyboard.press('Tab')
    if (!(await page.evaluate(() => (window as unknown as Marked).noteFocus()))) break
  }
  for (let index = 0; ; index += 1) {
    const enter = (group: number) => (window as unknown as Marked).enterChoices(group)
    const size = await page.evaluate(enter, index)
    if (size === undefined) break
    for (let step = 1; step < size; step += 1) {
      await page.keyboard.press('ArrowRight')
      await page.evaluate(() => (window as unknown as Marked).noteFocus())
    }
  }
  return page.evaluate(() => (window as unknown as Marked).endOfWalk())
}

/** Until nothing more comes. The network is never idle, because the page listens to the server. */
async function settled(page: Page): Promise<void> {
  let before = -1
  await expect
    .poll(
      async () => {
        const now = await page.locator('a, button, input, [aria-busy=true]').count()
        const isSame = now === before
        before = now
        return isSame
      },
      { intervals: [200] },
    )
    .toBe(true)
}

const linksIn = (page: Page, part: string) =>
  page
    .locator(`${part} a[href^="/"]`)
    .evaluateAll((all) => all.map((one) => one.getAttribute('href') ?? ''))

test('Tab reaches everything that a mouse can press, and shows where it is', async ({
  page,
  browserName,
}) => {
  test.setTimeout(180_000)
  await page.goto('/settings/appearance')
  await expect(title(page)).toHaveText('Appearance')
  if (page.viewportSize()?.width === 1024) {
    await page.getByRole('button', { name: 'Show list' }).click()
  }
  const settings = await linksIn(page, 'body')
  await page.goto('/apps')
  await expect(title(page)).toBeVisible()
  const app = (await linksIn(page, 'main')).find((path) => path.startsWith('/a/')) ?? ''
  await page.goto('/add')
  await expect(title(page)).toBeVisible()
  const entry = (await linksIn(page, 'main')).find((path) => path.startsWith('/add/')) ?? ''
  await page.goto('/settings/users')
  await expect(title(page)).toHaveText('Users')
  await expect(page.locator('main a[href^="/settings/users/"]').first()).toBeVisible()
  const user =
    (await linksIn(page, 'main')).find((path) => path.startsWith('/settings/users/')) ?? ''
  const paths = new Set([...settings, '/apps', '/activity', entry, app, `${app}/settings`, user])
  expect(paths.size).toBeGreaterThan(20)

  const wrong: Record<string, Walk> = {}
  for (const path of paths) {
    await page.goto(path)
    await expect(title(page)).toBeVisible()
    await settled(page)
    const found = await walk(page)
    // They only scroll the pictures, for the mouse. With the keyboard the strip follows the focus.
    found.missed = found.missed.filter((one) => !/^button\[\] Move (back|forward)$/.test(one))
    // Safari lets no keyboard into its own field for colours. The code beside it does the same.
    if (browserName === 'webkit') {
      found.missed = found.missed.filter((one) => one !== 'input[] Own colour')
    }
    if (found.missed.length + found.unseen.length > 0 || found.steps < 5) wrong[path] = found
  }
  expect(wrong).toEqual({})
})

test('Home is arranged with nothing but keys, and the focus is never lost', async ({ page }) => {
  /** Presses a key until the thing with this name has the focus. */
  const go = async (key: string, name: string) => {
    const wanted = page.locator(':focus').and(page.getByLabel(name, { exact: true }))
    const words = page.locator(':focus').and(page.getByText(name, { exact: true }))
    const inside = page.locator(':focus').filter({ has: page.getByText(name, { exact: true }) })
    for (let step = 0; step < 60; step += 1) {
      if ((await wanted.or(words).or(inside).count()) > 0) return
      await page.keyboard.press(key)
    }
    throw new Error(`${key} does not lead to ${name}`)
  }
  const press = async (name: string) => {
    await go('Tab', name)
    await page.keyboard.press('Enter')
  }
  const choose = async (name: string) => {
    await expect(page.getByRole('menu')).toBeVisible()
    await go('ArrowDown', name)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  const keepsFocus = () => expect(page.locator(':focus')).toHaveCount(1)
  const names = page
    .getByRole('main')
    .getByRole('list', { name: 'Widgets' })
    .getByRole('heading', { level: 2 })

  await page.goto('/')
  await expect(names).toHaveText(['Favourite apps', 'Running now', 'Recent activity'])
  await press('Customise')
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible()
  await keepsFocus()

  await press('Add widget')
  await choose('Note')
  await expect(page.getByRole('dialog')).toBeVisible()
  await go('Tab', 'Title')
  await page.keyboard.type('Router')
  await go('Tab', 'Text')
  await page.keyboard.type('Behind the shelf.')
  await press('Save widget')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await keepsFocus()
  // While arranging, everything shows its place, also what has nothing to say.
  const quiet = 'Needs attention'
  await expect(names).toHaveText([
    quiet,
    'Favourite apps',
    'Running now',
    'Recent activity',
    'Router',
  ])

  await press('Actions for Router')
  await choose('Move forward')
  await keepsFocus()
  await expect(names).toHaveText([
    quiet,
    'Favourite apps',
    'Running now',
    'Router',
    'Recent activity',
  ])
  await press('Actions for Running now')
  await choose('Remove')
  await keepsFocus()
  // The next widget has taken its place, and the focus with it.
  await expect(page.getByRole('button', { name: 'Move Router' })).toBeFocused()
  await press('Done')
  await expect(page.getByRole('button', { name: 'Customise' })).toBeVisible()
  await keepsFocus()
  await page.reload()
  await expect(names).toHaveText(['Favourite apps', 'Router', 'Recent activity'])
})

test('after Escape the focus is on what opens the list again, also with its tooltip open', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/settings/backup')
  await expect(title(page)).toHaveText('Backup')
  const open = page.getByRole('button', { name: 'Show list' })
  await open.press('Enter')
  // The button is gone while the list is open, and the focus is in the list.
  await expect(page.locator('aside :focus')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
  // It stays there, and is not on "Back up now" a moment later.
  await page.waitForTimeout(300)
  await expect(open).toBeFocused()
  await open.hover()
  await expect(page.getByText(/^Show list/)).toBeVisible()
  await accessible(page)
})

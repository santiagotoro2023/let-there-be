import { accessible, expect, test, title } from './test.ts'

const gone = 'No connection to the server. Trying again.'

test('says when the server goes away, waits with changes, and goes on by itself', async ({
  browser,
  empty,
}) => {
  const marco = await empty.setUp()
  const context = await browser.newContext({
    baseURL: empty.address,
    storageState: marco.client.state(),
  })
  const page = await context.newPage()
  await page.goto('/settings/networks')
  const consoles = page.getByRole('switch', {
    name: 'Consoles of machines and containers, Internet',
  })
  await expect(consoles).toBeEnabled()

  await empty.stop()
  await expect(page.getByText(gone)).toBeVisible({ timeout: 10_000 })
  // The page stays, and what changes something is off.
  await expect(title(page)).toHaveText('Networks and access')
  await expect(consoles).toBeDisabled()
  await accessible(page)

  await empty.startAgain()
  await expect(page.getByText(gone)).toBeHidden({ timeout: 10_000 })
  await expect(consoles).toBeEnabled()
  await context.close()
})

test('leaves the page alone for a restart that takes a moment', async ({ browser, empty }) => {
  const marco = await empty.setUp()
  const context = await browser.newContext({
    baseURL: empty.address,
    storageState: marco.client.state(),
  })
  const page = await context.newPage()
  // The page's own clock: how fast this computer starts a server must not decide.
  await page.clock.install()
  await page.goto('/')
  await expect(title(page)).toBeVisible()
  const spoken: string[] = []
  await page.exposeFunction('heard', (text: string) => spoken.push(text))
  await page.evaluate(() => {
    new MutationObserver(() => {
      const text = document.querySelector('footer [role=status]')?.textContent
      if (text) (window as unknown as { heard: (text: string) => void }).heard(text)
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
  const events = (request: { url: () => string }) => request.url().endsWith('/api/events')
  // A timer that nobody needs any more would keep it alive, and Docker waiting.
  const begun = Date.now()
  let failed = 0
  page.on('requestfailed', (request) => (failed += events(request) ? 1 : 0))
  await empty.stop()
  expect(Date.now() - begun).toBeLessThan(2000)
  // It tries twice in vain, a second apart.
  await expect
    .poll(
      async () => {
        await page.clock.runFor(100)
        return failed
      },
      { intervals: [50] },
    )
    .toBe(2)
  await empty.startAgain()
  const back = page.waitForResponse((answer) => events(answer) && answer.ok())
  await page.clock.runFor(1000)
  await back
  await page.clock.resume()
  await page.waitForTimeout(1500)
  expect(spoken).toEqual([])
  await context.close()
})

test('what somebody changes shows on open pages of others at once', async ({
  page,
  as,
  family,
}) => {
  const uma = await family.add(family.marco, 'Uma')
  const theirs = await as(uma)
  await theirs.goto('/')
  await expect(theirs.getByRole('button', { name: 'Uma' })).toBeVisible()
  const luca = await as(family.luca)
  await luca.goto('/settings/users')
  await expect(luca.getByRole('row', { name: /Uma/ })).toContainText('Active')

  await page.goto('/settings/users')
  await page.getByRole('button', { name: 'Actions for Uma' }).click()
  await page.getByRole('menuitem', { name: 'Block' }).click()
  await expect(luca.getByRole('row', { name: /Uma/ })).toContainText('Blocked')
  await expect(title(theirs)).toHaveText('Sign in')
})

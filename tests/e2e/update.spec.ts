import about from '../../package.json' with { type: 'json' }
import { accessible, expect, test, title } from './test.ts'

test('a new version rings the bell, is asked for, and brings its own pages', async ({
  as,
  empty,
}, info) => {
  const zoe = await empty.setUp('Zoe')
  const page = await as(zoe)
  await page.goto('/settings/update')
  await expect(title(page)).toHaveText('Update Let There Be')
  await expect(page.getByText(`Version ${about.version} runs here`)).toBeVisible()
  await accessible(page)
  await page.screenshot({ path: info.outputPath('newest.png') })

  empty.machine.release('99.0.0')
  await page.getByRole('button', { name: 'Look now' }).click()
  await expect(page.getByText('Version 99.0.0 is ready')).toBeVisible()
  await expect(page.getByRole('link', { name: 'What is new' })).toHaveAttribute(
    'href',
    /releases\/tag\/v99\.0\.0$/,
  )
  await accessible(page)
  await page.screenshot({ path: info.outputPath('ready.png') })
  await page.goto('/alerts')
  await expect(page.getByText('Version 99.0.0 of Let There Be is ready.')).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'Update Let There Be' }).click()

  const begin = async () => {
    await page.getByRole('button', { name: 'Update', exact: true }).click()
    const go = page.getByRole('dialog').getByRole('button', { name: 'Update' })
    await expect(go).toBeVisible()
    await accessible(page, '[role=dialog]')
    await go.click()
    await expect(page.getByText('Version 99.0.0 is being installed')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(empty.machine.takeRequest()).toBe('99.0.0')
  }
  await begin()
  empty.machine.says('running', '99.0.0')
  await expect(page.getByText('Running', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('running.png') })
  empty.machine.says('failed', '99.0.0', 'signature')
  await expect(page.getByText('Version 99.0.0 was not installed')).toBeVisible()
  await expect(page.getByText(/not signed by the project/)).toBeVisible()
  await accessible(page)
  await page.screenshot({ path: info.outputPath('failed.png') })

  // The second time it works: the server is gone for a moment, and then it is another version.
  await begin()
  empty.machine.says('running', '99.0.0')
  await empty.stop()
  let loaded = 0
  page.on('load', () => (loaded += 1))
  const back = Promise.withResolvers<undefined>()
  await page.route('**/api/events', async (route) => {
    await back.promise
    await route.fulfill({
      contentType: 'text/event-stream',
      body: 'data: {"type":"hello","version":"99.0.0"}\n\n',
    })
  })
  await empty.startAgain()
  back.resolve(undefined)
  await expect.poll(() => loaded, { timeout: 15_000 }).toBe(1)
  // Still another version than the pages, because this one is only pretended. Once is enough.
  await expect(page.getByRole('button', { name: 'A new version runs. Reload' })).toBeVisible()
  expect(loaded).toBe(1)
})

test('without a machine that listens there is a command, and admins wait for an owner', async ({
  as,
  empty,
}) => {
  const zoe = await empty.setUp('Zoe')
  const tim = await empty.add(zoe, 'Tim', { roleId: 'admin', app: true })
  empty.machine.release('99.0.0')
  await zoe.client.post('/updates/look')
  const page = await as(tim)
  await page.goto('/settings/update')
  await expect(page.getByText('An owner can install it.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Update', exact: true })).toHaveCount(0)
  await page.getByRole('switch', { name: 'Look once a day' }).click()
  await page.reload()
  await expect(page.getByRole('switch', { name: 'Look once a day' })).not.toBeChecked()
})

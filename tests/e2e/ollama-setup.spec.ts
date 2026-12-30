import type { HelperView } from '../../packages/shared/src/index.ts'
import { startOllama, type FakeOllama } from '../../fakes/ollama/index.ts'
import { startProxmox, type FakeProxmox } from '../../fakes/proxmox/index.ts'
import { connect, type Resident } from '../house.ts'
import { accessible, expect, test, title } from './test.ts'

const secret = 'the-secret-of-the-agent'
let ollama: FakeOllama
let host: FakeProxmox
test.beforeEach(async () => {
  ;[ollama, host] = await Promise.all([startOllama({ secret }), startProxmox()])
})
test.afterEach(() => Promise.all([ollama.close(), host.close()]))
const connected = (owner: Resident) =>
  connect(owner, {
    ...{ name: 'Ollama', entry: 'ollama', category: 'ai' },
    ...{ address: ollama.address.href, credentials: { secret } },
  })

test('Ollama gets a machine with a graphics card, a first model, and helps', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connect(marco, {
    ...{ name: 'Proxmox', entry: 'proxmox', category: 'machines', address: host.address.href },
    credentials: host.credentials,
  })
  const page = await as(marco)
  // Nobody can get into a pretended machine. The pretended Ollama answers on this one.
  await page.route('**/api/hosts/free-address', (route) =>
    route.fulfill({ json: { address: '127.0.0.1' } }),
  )
  let asked: unknown
  await page.route('**/api/hosts/places', (route) => {
    asked = route.request().postDataJSON()
    return route.fulfill({ json: { task: 'made' } })
  })
  let state = 'running'
  await page.route('**/api/tasks/made', (route) => {
    const steps = ['image', 'number', 'machine', 'agent'].map((id, at) => ({
      ...{ id, startedAt: null, endedAt: null },
      state: state === 'done' || at < 3 ? 'done' : 'running',
    }))
    return route.fulfill({
      json: {
        ...{ id: 'made', kind: 'host.place', app: null, thing: 'ollama', state, steps },
        ...{ createdAt: '2026-12-30T10:00:00.000Z', endedAt: null, progress: null, problem: null },
        ...{ canUndo: true, canRepeat: false, log: [] },
      },
    })
  })
  await page.goto('/add/ollama')
  await expect(page.getByRole('button', { name: 'I already have it' })).toBeVisible()
  await page.getByRole('link', { name: 'Set up Ollama' }).click()
  await expect(page.getByRole('radio', { name: /machine of its own on Proxmox/ })).toBeChecked()
  await accessible(page)
  await page.getByRole('button', { name: 'Next' }).click()

  await expect(title(page)).toHaveText('What should the machine have?')
  // These cards are of no maker that helps Ollama. They can be chosen, but are not proposed.
  const cards = page.getByRole('radiogroup', { name: 'Graphics card' })
  await expect(cards.getByRole('radio', { name: /^None/ })).toBeChecked()
  await cards.getByRole('radio').first().click()
  await expect(cards.getByRole('radio').first()).toBeChecked()
  await page.getByLabel('Memory').fill('6')
  await expect(page.getByLabel('Address in your home network')).toHaveValue(/^127\.0\.0\.1\//)
  await accessible(page)
  await page.getByRole('button', { name: 'Set it up' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Make the machine, ' })).toBeVisible()
  expect(asked).toMatchObject({
    ...{ host: 'proxmox', module: 'ollama', card: expect.any(String) },
    size: { memory: 6144, disk: 64 },
  })

  await connected(marco)
  state = 'done'
  await expect(title(page)).toHaveText('Which model comes first?')
  // A few that suit this machine, from the smallest on, and what speaks for and against each.
  await expect(page.getByRole('radio', { name: /^qwen3\.5:9b/ })).toBeChecked()
  await page.getByRole('radio', { name: /^bonsai-2:4b/ }).click()
  await expect(page.getByText(/stored in half the space/)).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await expect(title(page)).toHaveText('Ollama is ready')
  await accessible(page)
  await page.getByRole('button', { name: 'Let it help here' }).click()
  await expect(page).toHaveURL(/\/a\/ollama$/)
  const { settings } = await marco.client.get<HelperView>('/helper')
  expect(settings).toMatchObject({ app: 'ollama', model: 'bonsai-2:4b' })
})

test('the settings of the server are changed here, after a question', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama/settings')
  await page.getByRole('tab', { name: 'Server' }).click()
  await expect(page.getByText(/^On ollama: 8\.6 GB of memory/)).toBeVisible()
  const save = page.getByRole('button', { name: 'Save and restart Ollama' })
  await expect(save).toBeDisabled()
  const folder = page.getByRole('textbox', { name: 'Folder of the models' })
  await folder.fill('/nowhere')
  await accessible(page)
  await save.click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Save and restart/ })
    .click()
  await expect(page.getByText('The settings were not changed').first()).toBeVisible()
  // What was typed is still there to be put right.
  await expect(folder).toHaveValue('/nowhere')
  await folder.fill('/models')
  await save.click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Save and restart/ })
    .click()
  await expect(page.getByText('Ollama runs with the new settings').first()).toBeVisible()
  await page.reload()
  await page.getByRole('tab', { name: 'Server' }).click()
  await expect(folder).toHaveValue('/models')
  await expect(page.getByText(/Listening on 127\.0\.0\.1/)).toBeVisible()
})

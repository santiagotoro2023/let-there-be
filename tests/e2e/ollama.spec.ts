import { startOllama, type FakeOllama } from '../../fakes/ollama/index.ts'
import { connect, type Resident } from '../house.ts'
import { accessible, expect, showList, test, title } from './test.ts'

let ollama: FakeOllama
/** A download has 25 steps: long enough to see it, and in some tests to reach "Stop" for certain. */
const quick = 60
const slow = 400
// eslint-disable-next-line no-empty-pattern -- Playwright wants to see which fixtures it needs
test.beforeEach(async ({}, { title }) => {
  ollama = await startOllama({ stepMs: title.includes('stop') ? slow : quick })
})
test.afterEach(() => ollama.close())
const connected = (owner: Resident, more: object = {}) =>
  connect(owner, {
    ...{ name: 'Ollama', entry: 'ollama', category: 'ai', address: ollama.address.href, ...more },
  })

test('a model is downloaded, also while nobody looks, and deleted after a question', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  await showList(page)
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await expect(title(page)).toHaveText('Models')
  const table = page.getByRole('table', { name: 'Models' })
  await expect(table.getByRole('link', { name: 'qwen3:0.6b' })).toBeVisible()
  await accessible(page)

  await page.getByRole('button', { name: 'Download model' }).click()
  const sheet = page.getByRole('dialog', { name: 'Download model' })
  await sheet.getByLabel('Name of the model').fill('two words')
  await page.keyboard.press('Enter')
  await expect(sheet.getByText(/^Use letters, digits/)).toBeVisible()
  await sheet.getByRole('button', { name: /^gemma4:12b/ }).click()
  await expect(sheet.getByLabel('Name of the model')).toHaveValue('gemma4:12b')
  await accessible(page)
  await sheet.getByRole('button', { name: 'Download', exact: true }).click()
  const bar = page.getByRole('main').getByRole('progressbar', { name: 'gemma4:12b' })
  await expect(bar).toHaveAttribute('aria-valuetext', /MB of 523 MB/)
  await accessible(page)
  // Nobody looks.
  await page.goto('about:blank')
  await page.goto('/a/ollama/models')
  await expect(table.getByRole('link', { name: 'gemma4:12b' })).toBeVisible()
  await expect(bar).toBeHidden()

  await page.getByRole('button', { name: 'Actions for gemma4:12b' }).click()
  await page.getByRole('menuitem', { name: 'Delete model' }).click()
  await page.getByRole('button', { name: 'Delete model', exact: true }).click()
  await expect(table.getByRole('link', { name: 'gemma4:12b' })).toBeHidden()
  await page.goto('/activity')
  await expect(page.getByText('Model deleted').first()).toBeVisible()
})

test('a download that fails says why, and another one can be stopped', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  const download = async (name: string) => {
    await page.goto('/a/ollama/models')
    await page.getByRole('button', { name: 'Download model' }).click()
    await page.getByLabel('Name of the model').fill(name)
    await page.keyboard.press('Enter')
  }
  await download('nope')
  await page.getByRole('button', { name: /task/ }).click()
  const tasks = page.getByRole('dialog')
  await tasks.getByRole('button', { name: /Download model: nope:latest/ }).click()
  await expect(tasks.getByRole('alert')).toHaveText(/^There is no model with this name/)
  await accessible(page)

  await download('gemma4:12b')
  await page.getByRole('button', { name: 'Details' }).click()
  await tasks.getByRole('button', { name: 'Stop', exact: true }).click()
  const question = page.getByRole('dialog', { name: 'Stop Download model: gemma4:12b?' })
  await question.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(tasks.getByText('Undone')).toBeVisible()
  await expect(tasks.getByRole('button', { name: 'Stop', exact: true })).toBeHidden()
})

test('a question to stop goes away when the download ends first', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama/models')
  await page.getByRole('button', { name: 'Download model' }).click()
  await page.getByLabel('Name of the model').fill('gemma4:12b')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Details' }).click()
  const tasks = page.getByRole('dialog', { name: /^Download model: gemma4/ })
  await tasks.getByRole('button', { name: 'Stop', exact: true }).click()
  const question = page.getByRole('dialog', { name: 'Stop Download model: gemma4:12b?' })
  await expect(question).toBeVisible()
  await expect(question).toBeHidden({ timeout: 15_000 })
  await expect(tasks.getByText('Done', { exact: true })).toBeVisible()
})

test('a model of one’s own: changed, saved under a name, changed again', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama/models/qwen3:0.6b')
  await expect(title(page)).toHaveText('qwen3:0.6b')
  // What the model brings along, not what Ollama would take.
  const freedom = page.getByRole('textbox', { name: 'Freedom' })
  await expect(freedom).toHaveValue('0.6')
  await expect(page.getByRole('button', { name: 'Save as new model' })).toBeHidden()
  await freedom.fill('0.2')
  await freedom.press('Tab')
  await page.getByLabel('Instructions').fill('Answer in one word.')
  await page.getByRole('button', { name: 'Advanced' }).click()
  await page.getByRole('button', { name: 'Add message' }).click()
  await page.getByLabel('Text of message 1').fill('hi')
  await accessible(page)

  await page.getByRole('button', { name: 'Save as new model' }).click()
  const dialog = page.getByRole('dialog', { name: 'Save as new model' })
  await dialog.getByLabel('Name').fill('qwen3:0.6b')
  await page.keyboard.press('Enter')
  await expect(dialog.getByText(/already a model with this name/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Replace model' })).toBeVisible()
  await dialog.getByLabel('Name').fill('brief')
  await page.keyboard.press('Enter')

  await expect(title(page)).toHaveText('brief:latest')
  await expect(page.getByText('Made from qwen3:0.6b')).toBeVisible()
  await expect(freedom).toHaveValue('0.2')
  await expect(page.getByLabel('Instructions')).toHaveValue('Answer in one word.')
  // Back to what the original has.
  await page.getByRole('button', { name: 'Back to default' }).first().click()
  await expect(freedom).toHaveValue('0.6')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeHidden()
  await page.reload()
  await expect(freedom).toHaveValue('0.6')
  await expect(page.getByLabel('Instructions')).toHaveValue('Answer in one word.')
})

test('whoever may only use it sees the models, and no button that would refuse them', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  const anna = await empty.add(marco, 'Anna')
  await connected(marco, { roleIds: ['member'] })
  const page = await as(anna)
  await page.goto('/a/ollama/models')
  await expect(page.getByRole('link', { name: 'qwen3:0.6b' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download model' })).toBeHidden()
  await page.getByRole('link', { name: 'qwen3:0.6b' }).click()
  await expect(page.getByLabel('Instructions')).toBeDisabled()
  await expect(page.getByText('As its maker published it.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Actions for qwen3:0.6b' }).click()
  await page.getByRole('menuitem', { name: 'For 4 hours' }).click()
  await expect(page.getByText(/^In memory until/)).toBeVisible()
  await page.getByRole('button', { name: 'Actions for qwen3:0.6b' }).click()
  await expect(page.getByRole('menuitem', { name: 'Delete model' })).toBeHidden()
  await page.getByRole('menuitem', { name: 'Take out of memory' }).click()
  await expect(page.getByText('Not in memory')).toBeVisible()
})

test('every setting of the server is shown, with the reason why it is not changed here', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama/settings')
  await page.getByRole('tab', { name: 'Server' }).click()
  await expect(page.getByText('Shown, not changed here')).toBeVisible()
  await expect(page.getByText('OLLAMA_KEEP_ALIVE')).toBeVisible()
  await accessible(page)
  await page.getByRole('searchbox', { name: 'Search for a setting' }).fill('nvidia')
  await expect(page.getByText('CUDA_VISIBLE_DEVICES')).toBeVisible()
  await expect(page.getByText('OLLAMA_KEEP_ALIVE')).toBeHidden()
})

test('the account at ollama.com: signed in elsewhere, seen here, and signed out', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  // Nothing in a test goes to the real one.
  await page.context().route('https://ollama.com/**', (route) => route.fulfill({ body: 'connect' }))
  await page.goto('/a/ollama/settings')
  await page.getByRole('tab', { name: 'Cloud' }).click()
  await expect(page.getByText('Not signed in')).toBeVisible()
  const opened = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Sign in' }).click()
  await (await opened).close()
  await expect(page.getByText('Waiting until you have connected it')).toBeVisible()
  ollama.account = 'in'
  await expect(page.getByText('marco@example.org')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('US$12.50 of US$20.00')).toBeVisible()
  await expect(page.getByText('16 questions, 32,000 tokens read, 6,000 written')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Sign out' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('Not signed in')).toBeVisible()
})

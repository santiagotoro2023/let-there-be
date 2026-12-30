import type { Page } from '@playwright/test'
import type { ActivityPage, HelperView, NewApp } from '../../packages/shared/src/index.ts'
import { startOllama, type FakeOllama } from '../../fakes/ollama/index.ts'
import { connect, type Resident } from '../house.ts'
import { accessible, expect, test, title } from './test.ts'

const model = 'qwen3:0.6b'
let ollama: FakeOllama
// eslint-disable-next-line no-empty-pattern -- Playwright wants to see which fixtures it needs
test.beforeEach(async ({}, { title: name }) => {
  ollama = await startOllama({ stepMs: name.includes('middle') ? 300 : 5 })
})
test.afterEach(() => ollama.close())

/** Ollama is connected, and its model helps everybody. */
const prepare = async ({ client }: Resident, more: Partial<NewApp> = {}) => {
  await connect({ client } as Resident, {
    ...{ name: 'Ollama', entry: 'ollama', category: 'ai', address: ollama.address.href },
    ...more,
  })
  const { settings } = await client.get<HelperView>('/helper')
  await client.patch('/helper', { ...settings, app: 'ollama', model })
}
const panel = (page: Page) => page.getByRole('complementary', { name: 'Helper' })
const field = (page: Page) => panel(page).getByRole('textbox', { name: 'Message' })
const said = (page: Page) =>
  panel(page).getByRole('region', { name: 'Conversation' }).locator('ol').first().locator('> li')
const ask = async (page: Page, text: string) => {
  await field(page).fill(text)
  await page.keyboard.press('Enter')
}
const finished = (page: Page) =>
  expect(panel(page).getByRole('status').filter({ hasText: 'Answer is finished' })).toBeAttached({
    timeout: 20_000,
  })
/** What the model was told last, all of it. */
const told = () =>
  JSON.stringify(ollama.asked.filter(({ path }) => path === '/api/chat').at(-1)?.body)

test('an admin chooses a model, tries it, and from then on it helps', async ({ as, empty }) => {
  const marco = await empty.setUp()
  const page = await as(marco)
  await page.goto('/settings/helper')
  await expect(title(page)).toHaveText('Helper')
  await expect(page.getByText('The helper needs a language model.')).toBeVisible()
  // Without a model there is no trace of it.
  await expect(page.getByRole('button', { name: 'Helper' })).toHaveCount(0)
  await page.keyboard.press('Control+j')
  await expect(panel(page)).toHaveCount(0)

  await connect(marco, {
    ...{ name: 'Ollama', entry: 'ollama', category: 'ai', address: ollama.address.href },
  })
  await expect(page.getByRole('radio', { name: 'Nobody' })).toBeChecked()
  await page.getByRole('radio', { name: model }).click()
  await expect(page.getByText('Not tried yet')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Helper' })).toBeVisible()
  await accessible(page)

  await page.getByRole('button', { name: 'Try it' }).click()
  // The model of the test says what it was asked, and uses no tool for that.
  await expect(page.getByText('It did not manage to look it up')).toBeVisible()
  await accessible(page)

  await page.getByRole('radio', { name: 'Only some' }).click()
  await page.getByRole('checkbox', { name: 'Admin' }).click()
  await page.getByRole('button', { name: 'Advanced' }).click()
  await page.getByLabel('What it should always know').fill('The printer is in the cellar.')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Helper saved')).toBeVisible()
  await expect
    .poll(async () => (await marco.client.get<HelperView>('/helper')).settings)
    .toMatchObject({
      ...{ app: 'ollama', model, everyone: false, roleIds: ['admin'] },
      instructions: 'The printer is in the cellar.',
    })

  await page.getByRole('radio', { name: 'Nobody' }).click()
  await expect(page.getByRole('button', { name: 'Helper' })).toHaveCount(0)
})

test('it sits beside every page, sees that page, and looks things up', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await prepare(marco)
  const page = await as(marco)
  await page.goto('/a/ollama/models')
  await expect(page.getByRole('link', { name: model })).toBeVisible()
  await page.keyboard.press('Control+j')
  // Typing works at once.
  await expect(field(page)).toBeFocused()
  await expect(panel(page).getByText('This page: Models')).toBeVisible()
  await expect(panel(page).getByRole('list', { name: 'Suggestions' })).toContainText(
    'Which of these models is good for what?',
  )
  await accessible(page)
  await ask(page, 'Use the tool list_apps')
  await finished(page)
  await expect(said(page).last()).toContainText('Looked at all apps')
  await expect(said(page).last()).toContainText('"name":"Ollama"')
  expect(told()).toContain('look_at_page')
  expect(told()).toContain('523 MB')
  await accessible(page)

  // The conversation goes on while somebody moves, and one page can be kept to oneself.
  await page.getByRole('link', { name: 'Home' }).last().click()
  await expect(panel(page).getByText('This page: Home')).toBeVisible()
  await expect(said(page)).toHaveCount(2)
  await panel(page).getByRole('button', { name: 'Do not show it Home' }).click()
  await ask(page, 'And now')
  await expect(said(page)).toHaveCount(4)
  await finished(page)
  expect(told()).not.toContain('look_at_page')

  await panel(page).getByRole('button', { name: 'New conversation' }).click()
  await expect(said(page)).toHaveCount(0)
  await expect(field(page)).toBeFocused()
  await panel(page).getByRole('button', { name: 'Earlier conversations' }).click()
  await page.getByRole('menuitem', { name: 'Use the tool list_apps' }).click()
  await expect(said(page)).toHaveCount(4)

  // Escape closes it and gives the focus back.
  await field(page).focus()
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Helper' })).toBeFocused()
})

test('it proposes, and only a click does it', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await prepare(marco)
  const page = await as(marco)
  await page.goto('/a/ollama/models')
  await page.getByRole('button', { name: 'Helper' }).click()
  await ask(page, `Use the tool ollama__model_copy with {"name":"${model}","to":"twin"}`)
  await finished(page)
  const card = panel(page).getByRole('region', { name: 'Proposal' })
  await expect(card).toContainText(`Copy ${model} to twin`)
  await expect(page.getByRole('link', { name: 'twin:latest' })).toHaveCount(0)
  await accessible(page)
  await card.getByRole('button', { name: 'Copy' }).click()
  await expect(card).toContainText('Done')
  await expect(page.getByRole('link', { name: 'twin:latest' })).toBeVisible()

  // Something that is lost. Without a yes it stays.
  await ask(page, 'Use the tool ollama__model_delete with {"name":"twin"}')
  await expect(said(page)).toHaveCount(4)
  await finished(page)
  await card.last().getByRole('button', { name: 'Cancel' }).click()
  await expect(card.last()).toContainText('Cancelled')
  await expect(page.getByRole('link', { name: 'twin:latest' })).toBeVisible()
  await ask(page, 'Use the tool ollama__model_delete with {"name":"twin"} now')
  await expect(said(page)).toHaveCount(6)
  await finished(page)
  await card.last().getByRole('button', { name: 'Delete' }).click()
  await expect(card.last()).toContainText('Done')
  await expect(page.getByRole('link', { name: 'twin:latest' })).toHaveCount(0)

  // The log says whose idea it was, and who said yes.
  const { entries } = await marco.client.get<ActivityPage>('/activity?app=ollama')
  expect(entries[0]).toMatchObject({ kind: 'ollama.model.delete', proposedBy: model })
  await page.goto('/activity')
  await expect(page.getByText(`Marco, proposed by ${model}`).first()).toBeVisible()
})

test('what does not work says why, and can be tried again', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await prepare(marco)
  const page = await as(marco)
  await page.goto('/')
  await page.getByRole('button', { name: 'Helper' }).click()
  await ask(page, 'Use the tool ollama__model_copy with {"name":"gone","to":"twin"}')
  await finished(page)
  const card = panel(page).getByRole('region', { name: 'Proposal' })
  await card.getByRole('button', { name: 'Copy' }).click()
  await expect(card.getByRole('alert')).toContainText('There is no model with this name.')
  await expect(card.getByRole('button', { name: 'Try again' })).toBeVisible()

  await ollama.close()
  await ask(page, 'Are you there?')
  await expect(panel(page).getByText('Ollama does not answer.', { exact: true })).toBeVisible()
  await panel(page).getByRole('button', { name: 'Change helper' }).click()
  await expect(page).toHaveURL(/\/settings\/helper$/)
})

test('a guest has a helper that knows nothing of what they do not see', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await prepare(marco)
  const nina = await empty.add(marco, 'Nina', { roleId: 'guest' })
  const page = await as(nina)
  await page.goto('/')
  await page.getByRole('button', { name: 'Helper' }).click()
  await ask(page, 'Use the tool list_apps')
  await finished(page)
  await expect(said(page).last()).toContainText('{"apps":[]}')
  expect(told()).not.toContain('ollama__')
  expect(told()).not.toContain('127.0.0.1')
  await accessible(page)
})

test('an answer can be stopped in the middle', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await prepare(marco)
  const page = await as(marco)
  await page.goto('/')
  await page.getByRole('button', { name: 'Helper' }).click()
  await ask(page, 'one two three four five six seven eight nine ten eleven twelve')
  await expect(said(page).last()).toContainText('You said: one')
  await panel(page).getByRole('button', { name: 'Stop answer' }).click()
  await expect(said(page).last()).toContainText('Stopped.')
})

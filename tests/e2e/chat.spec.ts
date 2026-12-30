import type { Page } from '@playwright/test'
import { startOllama, type FakeOllama } from '../../fakes/ollama/index.ts'
import { connect, type Resident } from '../house.ts'
import { accessible, expect, showList, test, title } from './test.ts'

let ollama: FakeOllama
/** Between two words. Where a test does something in the middle of an answer, it has the time. */
const quick = 10
const slow = 400
// eslint-disable-next-line no-empty-pattern -- Playwright wants to see which fixtures it needs
test.beforeEach(async ({}, { title }) => {
  ollama = await startOllama({
    stepMs: title.includes('middle') ? slow : quick,
    sees: title.includes('picture'),
  })
})
test.afterEach(() => ollama.close())
const connected = (owner: Resident, more: object = {}) =>
  connect(owner, {
    ...{ name: 'Ollama', entry: 'ollama', category: 'ai', address: ollama.address.href, ...more },
  })

/** What reached the model. */
const questions = () => ollama.asked.filter(({ path }) => path === '/api/chat')

const field = (page: Page) => page.getByRole('textbox', { name: 'Message' })
const answers = (page: Page) =>
  // Answers can have lists of their own.
  page.getByRole('region', { name: 'Conversation' }).locator('> ol > li')
const ask = async (page: Page, text: string) => {
  await field(page).fill(text)
  await page.keyboard.press('Enter')
}
const finished = (page: Page) =>
  expect(page.getByRole('status').filter({ hasText: 'Answer is finished' })).toBeAttached({
    timeout: 20_000,
  })
const sidebar = (page: Page) => page.getByRole('complementary')

test('a chat begins with a question, and everything in it can be asked again', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  await expect(title(page)).toHaveText('New chat')
  // Typing works at once, without a click.
  await expect(field(page)).toBeFocused()
  await accessible(page)
  await ask(page, 'Good morning')
  await expect(page).toHaveURL(/\/a\/ollama\/chat\/[\w-]{36}$/)
  await finished(page)
  await expect(title(page)).toHaveText('Good morning')
  await expect(answers(page).last()).toContainText('You said: Good morning')
  await expect(page.getByText(/^qwen3:0.6b, .* tokens per second$/)).toBeVisible()
  await page.getByRole('button', { name: 'Thoughts' }).click()
  await expect(page.getByText('Somebody wrote something.')).toBeVisible()
  await accessible(page)

  await ask(page, 'And now')
  await expect(answers(page)).toHaveCount(4)
  await finished(page)
  // Other words, and what came after is gone.
  await answers(page).first().hover()
  await answers(page).first().getByRole('button', { name: 'Edit message' }).click()
  await page.getByRole('textbox', { name: 'Edit message' }).fill('Good evening')
  await accessible(page)
  await answers(page).first().getByRole('button', { name: 'Send' }).click()
  await expect(answers(page)).toHaveCount(2)
  await expect(answers(page).last()).toContainText('You said: Good evening')
  await finished(page)
  await page.getByRole('button', { name: 'Answer again' }).click()
  await finished(page)
  await expect(answers(page)).toHaveCount(2)
  await expect.poll(() => questions().length).toBe(4)
})

test('an answer goes on while nobody looks, and can be stopped in the middle', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  await ask(page, 'one two three four five six seven eight nine ten')
  await expect(answers(page).last()).toContainText('You said: one two')
  const place = page.url()
  await page.goto('about:blank')
  await page.goto(place)
  // Everything so far is there at once, and the rest comes by itself.
  await expect(answers(page).last()).toContainText('You said: one two')
  await expect(answers(page).last()).toContainText('nine ten', { timeout: 15_000 })
  await finished(page)

  await ask(page, 'a b c d e f g h i j k l m n o p q r s t')
  await expect(answers(page).last()).toContainText('You said: a b')
  await page.getByRole('button', { name: 'Stop answer' }).click()
  await expect(page.getByText('Stopped.')).toBeVisible()
  await expect(answers(page).last()).not.toContainText('s t')
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible()
})

test('chats are found, renamed, deleted and brought back', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  await ask(page, 'Tomatoes in June')
  await finished(page)
  await page.keyboard.press('Alt+n')
  await expect(title(page)).toHaveText('New chat')
  await ask(page, 'A letter to the bank')
  await finished(page)
  await showList(page)
  await expect(sidebar(page).getByRole('link', { name: /Tomatoes/ })).toBeVisible()

  await page.getByRole('searchbox', { name: 'Search for chats' }).fill('bank')
  await expect(sidebar(page).getByRole('link', { name: /Tomatoes/ })).toBeHidden()
  await expect(sidebar(page).getByRole('link', { name: /letter/ })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search for chats' }).fill('nothing like it')
  await expect(sidebar(page).getByText('Nothing matches.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear search' }).click()

  // On a small screen it lies above the page. A click beside it closes it.
  const beside = page.getByRole('button', { name: 'Hide list' })
  if (await beside.isVisible()) await beside.click({ position: { x: 800, y: 400 } })
  await page.getByRole('button', { name: 'Actions for A letter to the bank' }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Bank')
  await page.keyboard.press('Enter')
  await expect(title(page)).toHaveText('Bank')
  await page.getByRole('button', { name: 'Actions for Bank' }).click()
  await page.getByRole('menuitem', { name: 'Delete chat' }).click()
  await expect(title(page)).toHaveText('New chat')
  await showList(page)
  await expect(sidebar(page).getByRole('link', { name: /Tomatoes/ })).toBeVisible()
  await expect(sidebar(page).getByRole('link', { name: /^Bank/ })).toBeHidden()
  await page.getByRole('button', { name: 'Undo' }).click()
  await showList(page)
  await sidebar(page).getByRole('link', { name: /^Bank/ }).click()
  await expect(answers(page).last()).toContainText('You said: A letter to the bank')

  await page.goto('/a/ollama/chat/00000000-0000-4000-8000-000000000000')
  await expect(page.getByText('This chat is not here.')).toBeVisible()
  await accessible(page)
})

test('what is set for a chat reaches the model', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  await page.getByRole('button', { name: 'Settings of this chat' }).click()
  const sheet = page.getByRole('dialog', { name: 'Settings of this chat' })
  await sheet.getByLabel('Instructions').fill('Answer in one word.')
  await sheet.getByRole('textbox', { name: 'Freedom' }).fill('0.1')
  await page.keyboard.press('Tab')
  await sheet.getByRole('button', { name: 'Advanced' }).click()
  await sheet.getByRole('combobox', { name: 'Form of the answer' }).click()
  await page.getByRole('option', { name: 'JSON with a schema' }).click()
  await sheet.getByLabel('JSON schema').fill('{')
  await expect(sheet.getByText(/^This is not a JSON schema/)).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled()
  await accessible(page)
  await sheet.getByLabel('JSON schema').fill('{"type":"object"}')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()

  await page.getByRole('button', { name: 'qwen3:0.6b', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Off' }).click()
  await ask(page, 'Hello')
  await finished(page)
  expect(questions().at(-1)?.body).toMatchObject({
    ...{ think: false, format: { type: 'object' }, options: { temperature: 0.1 } },
    messages: [
      { role: 'system', content: 'Answer in one word.' },
      { role: 'user', content: 'Hello' },
    ],
  })
  // They stay with the chat.
  await page.reload()
  await page.getByRole('button', { name: 'Settings of this chat' }).click()
  await expect(sheet.getByLabel('Instructions')).toHaveValue('Answer in one word.')
  await expect(sheet.getByRole('textbox', { name: 'Freedom' })).toHaveValue('0.1')
})

test('an answer is drawn, and nothing in it is loaded from elsewhere', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  await ask(page, 'markdown')
  await finished(page)
  const answer = answers(page).last()
  await expect(answer.getByRole('table')).toBeVisible()
  await expect(answer.locator('img, script, iframe')).toHaveCount(0)
  await answer.getByRole('button', { name: 'Copy code' }).click()
  await expect(page.getByText('Code copied')).toBeVisible()
  await accessible(page)
})

test('an answer that fails says why, and unfinished words are not lost', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  await ask(page, 'Good morning')
  await finished(page)
  await fetch(new URL('/__fake/fail', ollama.address), {
    method: 'POST',
    body: JSON.stringify({
      ...{ path: '/api/chat', status: 500, error: 'model requires more system memory' },
    }),
  })
  await ask(page, 'Are you there')
  await expect(answers(page).last().getByRole('alert')).toContainText(
    'model requires more system memory',
  )
  await accessible(page)
  await page.getByRole('button', { name: 'Answer again' }).click()
  await expect(answers(page).last()).toContainText('You said: Are you there')

  // An unfinished text waits while somebody looks something up.
  await field(page).fill('Half a sen')
  await showList(page)
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await expect(title(page)).toHaveText('Models')
  await page.goBack()
  await expect(field(page)).toHaveValue('Half a sen')
})

test('a picture goes along with a question, chosen or pasted', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  const pictures = page.getByRole('list', { name: 'Pictures' })
  const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"/>'
  const file = { name: 'plan.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(drawing) }
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Attach pictures' }).click()
  await (await choosing).setFiles([file, file])
  await expect(pictures.getByRole('listitem')).toHaveCount(2)
  await accessible(page)
  await page.getByRole('button', { name: 'Leave out: Picture 2' }).click()
  await expect(pictures.getByRole('listitem')).toHaveCount(1)

  await field(page).evaluate((element, text) => {
    const clipboardData = new DataTransfer()
    clipboardData.items.add(new File([text], 'pasted.svg', { type: 'image/svg+xml' }))
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }))
  }, drawing)
  await expect(pictures.getByRole('listitem')).toHaveCount(2)

  await ask(page, 'What is this?')
  await finished(page)
  // Two of them, and as JPEG.
  await expect(answers(page).last()).toContainText('I see 2 pictures of ffd8,ffd8.')
  await expect(answers(page).first().getByRole('img')).toHaveCount(2)
  await expect(pictures).toHaveCount(1)
  await accessible(page)
})

test('a model without eyes says so before anything is sent', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  const attach = page.getByRole('button', { name: 'qwen3:0.6b cannot see pictures.' })
  await expect(attach).toBeDisabled()
  // The reason is there for the keyboard as well.
  await attach.focus()
  await expect(attach).toBeFocused()
})

test('a chat searches the web, but only once somebody has switched that on', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/ollama')
  const web = page.getByRole('button', { name: 'Search the web' })
  await expect(web).toHaveAttribute('aria-pressed', 'false')
  await web.click()
  await expect(web).toHaveAttribute('aria-pressed', 'true')
  await ask(page, 'Use the tool web_search with {"query":"tomatoes"}')
  await finished(page)
  // Nobody is signed in there yet, and that is said.
  await expect(page.getByText(/not signed in at ollama\.com/)).toBeVisible()
  ollama.account = 'in'
  await page.getByRole('button', { name: 'Answer again' }).click()
  await expect(page.getByText('Searched the web for “tomatoes”')).toBeVisible()
  await expect(answers(page).last()).toContainText('All about tomatoes.')
  await accessible(page)
  await web.click()
  await expect(web).toHaveAttribute('aria-pressed', 'false')
  await ask(page, 'And now?')
  await expect(answers(page).last()).toContainText('You said: And now?')
  expect(questions().at(-1)?.body.tools).toBeUndefined()
})

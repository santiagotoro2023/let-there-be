import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/dev/gallery')
  await page.getByRole('tab', { name: 'Data' }).click()
  await expect(page.getByRole('textbox', { name: 'Compose file' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Load in the last two hours' })).toBeVisible()
})

test('no accessibility violations, also while editing widgets', async ({ page }) => {
  for (const editing of [false, true]) {
    if (editing) await page.getByRole('button', { name: 'Edit', exact: true }).click()
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
  }
})

test('the table sorts names with numbers the way people count', async ({ page }) => {
  const names = page.getByRole('table', { name: 'Things' }).getByRole('link')
  const long = 'a-name-that-is-much-longer-than-the-others-01'
  await expect(names).toHaveText([long, 'thing-2', 'thing-10', 'Übung'])
  await page.getByRole('button', { name: 'Name', exact: true }).click()
  await expect(names).toHaveText(['Übung', 'thing-10', 'thing-2', long])
  // What has no address stays last in both directions.
  await page.getByRole('button', { name: 'Address' }).click()
  await expect(names.last()).toHaveText('Übung')
  await page.getByRole('button', { name: 'Address' }).click()
  await expect(names.last()).toHaveText('Übung')
})

test('the menu of a row does not open the row', async ({ page }) => {
  await page.getByRole('button', { name: 'Actions for thing-2' }).click()
  await expect(page.getByRole('menuitem', { name: 'Remove' })).toBeVisible()
  expect(new URL(page.url()).hash).toBe('')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitem', { name: 'Remove' })).toHaveCount(0)
  // The row's link lies over its cells, so the click goes to a place and not to the cell.
  const cell = await page.getByRole('cell', { name: '10.0.0.10' }).boundingBox()
  if (!cell) throw new Error('The cell is not visible')
  await page.mouse.click(cell.x + 20, cell.y + 20)
  await expect(page).toHaveURL(/#1$/)
})

test('arrow keys read the chart, and a gap says so', async ({ page }) => {
  const chart = page.getByRole('slider', { name: 'Load in the last two hours' })
  await chart.focus()
  await page.keyboard.press('Home')
  await expect(chart).toHaveAttribute('aria-valuetext', 'Processor 39%, Memory 46%')
  await page.keyboard.press('End')
  await expect(chart).toHaveAttribute('aria-valuenow', '119')
  for (let i = 0; i < 55; i += 1) await page.keyboard.press('ArrowLeft')
  await expect(chart).toHaveAttribute('aria-valuetext', 'Processor No value, Memory No value')
})

test('widgets move by keyboard, by menu and by dragging', async ({ page }) => {
  const titles = page.getByRole('list', { name: 'Widgets' }).getByRole('heading')
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: 'Actions for one' }).click()
  await page.getByRole('menuitem', { name: 'Move back' }).click()
  await expect(titles).toHaveText(['load', 'two', 'one', 'three'])
  await expect(page.getByText('one is now number 3 of 4.')).toBeAttached()

  const from = await page.getByRole('button', { name: 'Move two' }).boundingBox()
  const to = await titles.filter({ hasText: 'three' }).boundingBox()
  if (!from || !to) throw new Error('A widget is not visible')
  await page.mouse.move(from.x + 8, from.y + 8)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y + 60, { steps: 5 })
  await page.mouse.move(to.x + 200, to.y + 40, { steps: 10 })
  await page.mouse.up()
  await expect(titles).toHaveText(['load', 'one', 'three', 'two'])
})

test('a widget that has to stay says why', async ({ page }) => {
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: 'Actions for one' }).click()
  await expect(
    page.getByRole('menuitem', { name: 'Stays while there is a problem' }),
  ).toBeDisabled()
})

test('the log follows until somebody scrolls up', async ({ page }) => {
  const log = page.getByRole('log', { name: 'Log of the thing' })
  const add = page.getByRole('button', { name: 'Add a line' })
  await add.click()
  await expect(log.getByText('A new line')).toBeInViewport()
  await log.hover()
  await page.mouse.wheel(0, -600)
  const newest = page.getByRole('button', { name: 'Jump to newest' })
  await expect(newest).toBeVisible()
  await add.click()
  await expect(log.getByText('A new line')).toHaveCount(0)
  await newest.click()
  await expect(log.getByText('A new line').last()).toBeInViewport()
  await expect(newest).toBeHidden()
})

test('the editor takes text and lets the keyboard out again', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Compose file' })
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('volumes:')
  await expect(editor).toContainText('volumes:')
  await page.keyboard.press('Tab')
  await expect(editor).not.toBeFocused()
})

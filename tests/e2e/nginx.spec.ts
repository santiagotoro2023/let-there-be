import { startNginx, type FakeNginx } from '../../fakes/nginx/index.ts'
import { startProxmox } from '../../fakes/proxmox/index.ts'
import { connect, type Resident } from '../house.ts'
import { accessible, expect, test, title, type Page } from './test.ts'

let web: FakeNginx
test.beforeEach(async () => {
  web = await startNginx()
})
test.afterEach(() => web.close())
const connected = (owner: Resident) =>
  connect(owner, {
    ...{ name: 'NGINX', entry: 'nginx', category: 'sites' },
    ...{ address: web.address.href, credentials: { secret: web.secret } },
  })
const review = (page: Page) => page.getByRole('dialog', { name: 'Apply this change?' })
const apply = async (page: Page) => {
  await expect(review(page).getByText('NGINX accepts it')).toBeVisible()
  await review(page).getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText('Does everything still work?')).toBeVisible()
}
const keep = async (page: Page) => {
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(page.getByText('Does everything still work?')).toBeHidden()
}
const file = '/etc/nginx/conf.d/let-there-be-photos.example.com.conf'

test('an app gets a name, and the site changes, goes off and is deleted', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/nginx')
  const table = page.getByRole('table', { name: 'Sites' })
  await expect(table.getByRole('row').filter({ hasText: 'wiki.example.ch' })).toContainText(
    'By hand',
  )
  await accessible(page)
  await page.getByRole('button', { name: 'New site' }).click()
  const sheet = page.getByRole('dialog', { name: 'New site' })
  const look = sheet.getByRole('button', { name: 'Check the change' })
  await expect(look).toBeDisabled()
  await sheet.getByLabel('Names').fill('photos.example.com')
  await sheet.getByLabel('Address of the app').fill('192.168.1.20:2283/photos')
  await expect(sheet.getByText(/^An address with nothing behind the port/)).toBeVisible()
  await sheet.getByLabel('Address of the app').fill('192.168.1.20:2283')
  await sheet.getByRole('radio', { name: /^Only certain networks/ }).click()
  await expect(sheet.getByLabel('Networks and addresses')).toHaveValue('192.168.1.0/24')
  await accessible(page)
  await look.click()
  await expect(review(page).getByRole('region', { name: file })).toContainText(
    'proxy_pass http://192.168.1.20:2283;',
  )
  await accessible(page)
  // Nothing is there before somebody says so.
  expect(web.files.has(file)).toBe(false)
  await apply(page)
  await accessible(page)
  await keep(page)
  expect(web.files.get(file)?.text).toContain('allow 192.168.1.0/24;')

  await table.getByRole('link', { name: 'photos.example.com' }).click()
  await expect(title(page)).toHaveText('photos.example.com')
  await expect(page.getByRole('main').getByText('Answers', { exact: true }).first()).toBeVisible()
  await accessible(page)
  await expect(page.getByRole('button', { name: 'Check the change' })).toBeDisabled()
  await page.getByRole('button', { name: 'All options' }).click()
  await page.getByLabel('More lines for NGINX').fill('nonsense on;')
  await page.getByRole('button', { name: 'Check the change' }).click()
  await expect(review(page).getByText(/unknown directive "nonsense".*line \d+/)).toBeVisible()
  await expect(review(page).getByRole('button', { name: 'Apply' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.getByLabel('More lines for NGINX').fill('add_header X-Robots-Tag "noindex";')
  await page.getByRole('button', { name: 'Check the change' }).click()
  await apply(page)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Does everything still work?')).toBeHidden()
  expect(web.files.get(file)?.text).not.toContain('noindex')

  const menu = page.getByRole('main').getByRole('button', { name: /^Actions for photos/ })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Turn off' }).click()
  await apply(page)
  await keep(page)
  await page.goto('/a/nginx')
  await expect(table.getByRole('row').filter({ hasText: 'photos' })).toContainText('Off')
  await table.getByRole('link', { name: 'photos.example.com' }).click()
  await menu.click()
  await page.getByRole('menuitem', { name: 'Delete site' }).click()
  await apply(page)
  await expect(title(page)).toHaveText('NGINX')
  await keep(page)
  await expect(table.getByRole('link', { name: 'photos.example.com' })).toHaveCount(0)
})

test('what somebody changes by hand stays, and every change can be undone', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/nginx/files')
  await accessible(page)
  await page
    .getByRole('table', { name: 'Files' })
    .getByRole('link', { name: 'conf.d/wiki.conf' })
    .click()
  const editor = page.getByRole('textbox', { name: '/etc/nginx/conf.d/wiki.conf' })
  await expect(editor).toContainText('proxy_pass http://10.0.0.30:3000;')
  await accessible(page)
  await editor.press('ControlOrMeta+End')
  await editor.pressSequentially('# mine')
  await page.getByRole('button', { name: 'Check the change' }).click()
  await apply(page)
  await keep(page)
  expect(web.files.get('/etc/nginx/conf.d/wiki.conf')?.text).toContain('# mine')

  await page.goto('/a/nginx/history')
  const table = page.getByRole('table', { name: 'History' })
  await expect(table.getByRole('row').filter({ hasText: 'wiki.conf' })).toContainText('Kept')
  await accessible(page)
  await table.getByRole('button', { name: 'Undo this' }).click()
  await apply(page)
  await keep(page)
  expect(web.files.get('/etc/nginx/conf.d/wiki.conf')?.text).not.toContain('# mine')
})

test('a stopped NGINX and a silent app are said, and it starts from here', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  web.running = false
  web.silent.add('http://10.0.0.30:3000')
  const page = await as(marco)
  await page.goto('/a/nginx')
  await expect(page.getByRole('main').getByText('NGINX is not running')).toBeVisible()
  await expect(page.getByRole('table', { name: 'Sites' })).toContainText('No answer')
  await page.getByRole('button', { name: 'Start NGINX' }).click()
  await expect(page.getByRole('main').getByText('NGINX is not running')).toBeHidden()
})

test('NGINX gets a machine of its own, and an app its first name', async ({ as, empty }) => {
  const marco = await empty.setUp()
  const host = await startProxmox()
  await connect(marco, {
    ...{ name: 'Proxmox', entry: 'proxmox', category: 'machines', address: host.address.href },
    credentials: host.credentials,
  })
  const page = await as(marco)
  // Nobody can get into a pretended machine. The pretended NGINX answers on this one.
  await page.route('**/api/hosts/free-address', (route) =>
    route.fulfill({ json: { address: '127.0.0.1' } }),
  )
  let asked: unknown
  await page.route('**/api/hosts/places', (route) => {
    asked = route.request().postDataJSON()
    return route.fulfill({ json: { task: 'made' } })
  })
  let state = 'running'
  await page.route('**/api/tasks/made', (route) =>
    route.fulfill({
      json: {
        ...{ id: 'made', kind: 'host.place', app: null, thing: 'gateway', state, steps: [] },
        ...{ createdAt: '2026-12-30T10:00:00.000Z', endedAt: null, progress: null, problem: null },
        ...{ canUndo: true, canRepeat: false, log: [] },
      },
    }),
  )
  await page.goto('/add/nginx')
  await page.getByRole('link', { name: 'Set up NGINX' }).click()
  await expect(page.getByRole('radio', { name: /machine of its own on Proxmox/ })).toBeChecked()
  await accessible(page)
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByLabel('Address in your home network')).toHaveValue(/^127\.0\.0\.1\//)
  await accessible(page)
  await page.getByRole('button', { name: 'Set it up' }).click()
  await expect(title(page)).toHaveText('Setting up NGINX')
  expect(asked).toMatchObject({ host: 'proxmox', module: 'nginx', name: 'gateway' })

  await connected(marco)
  state = 'done'
  await expect(title(page)).toHaveText('Which app gets a name first?')
  await accessible(page)
  await page.getByLabel('Names').fill('photos.example.com')
  await page.getByRole('combobox', { name: 'App' }).click()
  await page.getByRole('option', { name: 'Proxmox' }).click()
  await expect(page.getByLabel('Address of the app')).toHaveValue(host.address.origin)
  await page.getByRole('button', { name: 'Check the change' }).click()
  await apply(page)
  await expect(page).toHaveURL(/\/a\/nginx$/)
  await keep(page)
  expect(web.files.get(file)?.text).toContain(`proxy_pass ${host.address.origin};`)
  await host.close()
})

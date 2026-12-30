import { execFileSync } from 'node:child_process'
import { startNginx, type FakeNginx } from '../../fakes/nginx/index.ts'
import { startProxmox } from '../../fakes/proxmox/index.ts'
import { connect, type Resident } from '../house.ts'
import { accessible, expect, showList, test, title, type Page } from './test.ts'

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
/** Signed by itself, both on the way out only. */
const ownCertificate = (name: string) => {
  const made = execFileSync(
    'openssl',
    [
      ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes'],
      ...['-days', '365', '-subj', `/CN=${name}`, '-addext', `subjectAltName=DNS:${name}`],
      ...['-keyout', '-', '-out', '-'],
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  )
  const [key = '', chain = ''] = made.split(/(?=-----BEGIN CERTIFICATE-----)/)
  return { key, chain }
}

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
  await sheet.getByRole('textbox', { name: 'Names' }).fill('photos.example.com')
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

test('a certificate is got over the DNS and proposed for a site', async ({ as, empty }) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/nginx/certificates')
  await expect(page.getByText('No certificate yet')).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Set it up' }).click()
  const way = page.getByRole('dialog', { name: 'How certificates are got' })
  await way.getByRole('combobox', { name: 'Who keeps the DNS of your domain' }).fill('Cloudf')
  await page.getByRole('option', { name: 'Cloudflare', exact: true }).click()
  const token = way.getByLabel('API token with Zone:Read and DNS:Edit permission')
  await token.fill('opens-the-dns')
  await expect(token).toHaveAttribute('type', 'password')
  await accessible(page)
  await way.getByRole('button', { name: 'Agree and save' }).click()
  await expect(way).toBeHidden()
  expect(web.way?.values).toEqual({ CF_DNS_API_TOKEN: 'opens-the-dns' })

  // What opens the DNS stays over there. Here it only says that it is set.
  await page.getByRole('button', { name: 'How certificates are got' }).click()
  await expect(way.getByText('CF_DNS_API_TOKEN. Is set.')).toBeVisible()
  await expect(token).toHaveValue('')
  // Whoever leaves with Escape has changed nothing, also not from inside the select.
  const keeper = way.getByRole('combobox', { name: 'Who keeps the DNS of your domain' })
  await keeper.press('Escape')
  await expect(way).toBeHidden()
  await page.getByRole('button', { name: 'How certificates are got' }).click()
  await expect(keeper).toHaveValue('Cloudflare')
  await page.keyboard.press('Escape')
  await expect(way).toBeHidden()

  web.refuses = 'cloudflare: Invalid access token'
  await page.getByRole('button', { name: 'New certificate' }).click()
  const sheet = page.getByRole('dialog', { name: 'New certificate' })
  const get = sheet.getByRole('button', { name: 'Get certificate' })
  await sheet.getByRole('textbox', { name: 'Names' }).fill('example.com, *.example.com')
  await sheet.getByRole('radio', { name: /^Over port 80/ }).click()
  await expect(sheet.getByText('A name with a star needs the way over the DNS.')).toBeVisible()
  await expect(get).toBeDisabled()
  await sheet.getByRole('radio', { name: /^Over the DNS/ }).click()
  await accessible(page)
  await get.click()
  await expect(page.getByText('cloudflare: Invalid access token')).toBeVisible()
  await expect(page.getByText(/^The authority gave no certificate/).first()).toBeVisible()

  web.refuses = ''
  await page.goto('/a/nginx/certificates')
  await page.getByRole('button', { name: 'New certificate' }).click()
  await sheet.getByRole('textbox', { name: 'Names' }).fill('example.com, *.example.com')
  await get.click()
  const table = page.getByRole('table', { name: 'Certificates' })
  const row = table.getByRole('row').filter({ hasText: '*.example.com' })
  await expect(page.getByText('The certificate is ready')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(row).toContainText('Fine')
  await expect(row).toContainText(/in (89|90) days/)
  await accessible(page)

  await page.goto('/a/nginx')
  await page.getByRole('button', { name: 'New site' }).click()
  const site = page.getByRole('dialog', { name: 'New site' })
  await site.getByLabel('Names').fill('photos.example.com')
  await expect(site.getByRole('combobox', { name: 'Certificate' })).toContainText('*.example.com')
  await site.getByLabel('Address of the app').fill('192.168.1.20:2283')
  await site.getByRole('button', { name: 'Check the change' }).click()
  await apply(page)
  await keep(page)
  expect(web.files.get(file)?.text).toContain(
    'let-there-be/certificates/example.com/fullchain.pem;',
  )
})

test('a certificate that nobody could renew is said, renewed from here and deleted', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  const chain = '/etc/nginx/let-there-be/certificates/example.com/fullchain.pem'
  const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
  web.way = {
    ...{ authority: '', root: '', email: '', provider: 'cloudflare', resolvers: [], wait: 0 },
    values: { CF_DNS_API_TOKEN: 'opens-the-dns' },
  }
  const one = {
    ...{ name: 'example.com', names: ['example.com', '*.example.com'], how: 'dns' },
    ...{ chain, key: chain.replace('fullchain', 'privkey'), issuer: "Let's Encrypt E7" },
    ...{ from: at(-30), until: at(60), sites: [], problem: '', tried: at(-30) },
  }
  web.certificates = [one]
  web.files.set(file, {
    text: `server { listen 443 ssl; server_name photos.example.com; ssl_certificate ${chain}; }`,
    link: '',
  })
  await page.goto('/a/nginx/certificates')
  const row = page.getByRole('table', { name: 'Certificates' }).getByRole('row').nth(1)
  await expect(row).toContainText('photos.example.com')
  const menu = row.getByRole('button', { name: /^Actions for/ })
  await menu.click()
  await expect(page.getByRole('menuitem', { name: 'Delete certificate' })).toBeDisabled()
  await page.keyboard.press('Escape')

  // It ends soon, because nobody could renew it.
  one.until = at(5.5)
  one.problem = 'acme: too many requests'
  await page.reload()
  await expect(page.getByText(/could not be renewed$/)).toBeVisible()
  await expect(page.getByText(/acme: too many requests/)).toBeVisible()
  await accessible(page)
  await menu.click()
  await page.getByRole('menuitem', { name: 'Renew now' }).click()
  await expect(page.getByText('The certificate is ready')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(row).toContainText('Fine')

  web.files.delete(file)
  await page.goto('/a/nginx/certificates')
  await expect(row).not.toContainText('photos.example.com')
  await menu.click()
  await page.getByRole('menuitem', { name: 'Delete certificate' }).click()
  const ask = page.getByRole('dialog', { name: /^Delete the certificate for/ })
  await accessible(page)
  await ask.getByRole('button', { name: 'Delete certificate' }).click()
  await expect(page.getByText('No certificate yet')).toBeVisible()
  expect(web.certificates).toEqual([])
})

test('a certificate from elsewhere is brought, and its key is not shown again', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/nginx/certificates')
  await page.getByRole('button', { name: 'Import' }).click()
  const sheet = page.getByRole('dialog', { name: 'Import' })
  const save = sheet.getByRole('button', { name: 'Save certificate' })
  const { chain, key } = ownCertificate('home.example.com')
  await sheet.getByLabel('Name', { exact: true }).fill('home.example.com')
  await sheet.getByLabel('Certificate', { exact: true }).fill(chain)
  await expect(save).toBeDisabled()
  await sheet.getByLabel('Private key').fill(key)
  await accessible(page)
  await save.click()
  const table = page.getByRole('table', { name: 'Certificates' })
  await expect(table.getByRole('row').filter({ hasText: 'home.example.com' })).toContainText(
    'By you',
  )
  expect(web.certificates).toMatchObject([{ name: 'home.example.com', how: 'brought' }])
})

test('a remote desktop gets a port, which is changed, turned off and deleted', async ({
  as,
  empty,
}) => {
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  const ports = '/etc/nginx/let-there-be-ports.conf'
  await page.goto('/a/nginx')
  await showList(page)
  await page.getByRole('link', { name: 'Ports', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'No port forwarded' })).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Forward port' }).click()
  const sheet = page.getByRole('dialog', { name: 'Forward port' })
  const look = sheet.getByRole('button', { name: 'Check the change' })
  await sheet.getByRole('combobox', { name: 'What for' }).click()
  await page.getByRole('option', { name: 'Remote Desktop' }).click()
  await expect(sheet.getByLabel('Port at NGINX')).toHaveValue('3389')
  await expect(sheet.getByRole('radio', { name: 'TCP and UDP' })).toBeChecked()
  await expect(look).toBeDisabled()
  await sheet.getByLabel('Machine', { exact: true }).fill('192.168.1.50:3389')
  await expect(sheet.getByText('An address or a name, without a port.')).toBeVisible()
  await sheet.getByLabel('Machine', { exact: true }).fill('192.168.1.50')
  // Open for everybody, that is said clearly.
  await expect(sheet.getByText('Strangers will try to get in here')).toBeVisible()
  await sheet.getByLabel('Port at NGINX').fill('80')
  await expect(sheet.getByText('Your sites answer there.')).toBeVisible()
  await sheet.getByLabel('Port at NGINX').fill('3390')
  await accessible(page)
  await sheet.getByRole('radio', { name: /^Only certain networks/ }).click()
  await expect(sheet.getByText('Strangers will try to get in here')).toBeHidden()
  await look.click()
  await expect(review(page).getByRole('region', { name: ports })).toContainText(
    'proxy_pass 192.168.1.50:3389;',
  )
  expect(web.files.has(ports)).toBe(false)
  await apply(page)
  await keep(page)
  const row = page.getByRole('table', { name: 'Ports' }).getByRole('row')
  await expect(row.filter({ hasText: 'Remote Desktop' })).toContainText('3390 TCP and UDP')
  await expect(row.filter({ hasText: 'Remote Desktop' })).toContainText('Answers')
  expect(web.files.get(ports)?.text).toContain('allow 192.168.1.0/24;')
  expect(web.files.get('/etc/nginx/nginx.conf')?.text).toContain(`include ${ports};`)
  await accessible(page)

  const menu = page.getByRole('button', { name: 'Actions for Remote Desktop' })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  const again = page.getByRole('dialog', { name: 'Edit Remote Desktop' })
  await again.getByLabel('Name', { exact: true }).fill('Office')
  await again.getByRole('button', { name: 'Check the change' }).click()
  await apply(page)
  await keep(page)
  const office = page.getByRole('button', { name: 'Actions for Office' })
  await office.click()
  await page.getByRole('menuitem', { name: 'Turn off' }).click()
  await apply(page)
  await keep(page)
  await expect(row.filter({ hasText: 'Office' })).toContainText('Off')
  expect(web.files.get(ports)?.text).not.toContain('listen')
  await office.click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await apply(page)
  await keep(page)
  await expect(page.getByRole('heading', { name: 'No port forwarded' })).toBeVisible()
})

test('an NGINX that cannot forward ports says so, and what helps', async ({ as, empty }) => {
  web.canStream = false
  const marco = await empty.setUp()
  await connected(marco)
  const page = await as(marco)
  await page.goto('/a/nginx/ports')
  await expect(page.getByText(/package libnginx-mod-stream/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Forward port' })).toHaveCount(0)
  await accessible(page)
})

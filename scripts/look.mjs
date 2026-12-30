// Pictures of pages in every view that let-there-be-check asks for, and what an eye misses:
// text that is cut off, pages that scroll sideways, errors, requests to other servers.
//
//   node scripts/look.mjs                 all pages, with a server and people of its own
//   node scripts/look.mjs /a/wiki /apps   only these
//
// Pictures go to .review/look/<page>/<view>.png, one sheet per page to .review/look/<page>.png.
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import build from '../tests/build.ts'
import { setTimeout } from 'node:timers/promises'
import { startOllama } from '../fakes/ollama/index.ts'
import { connect, openFamily } from '../tests/house.ts'

build()
const family = await openFamily()
const base = family.address
// One that is shown inside, and one that needs attention.
await connect(family.marco, {
  ...{ name: 'Wiki', category: 'documents', embed: true },
  address: family.neighbour.at('wiki'),
})
family.neighbour.let('nginx', { down: true })
const ollama = await startOllama()
ollama.account = 'in'
await connect(family.marco, {
  ...{ name: 'Ollama', entry: 'ollama', category: 'ai', address: ollama.address.href },
})
const chats = family.marco.client
const { id: chat } = await chats.post('/apps/ollama/chats', {
  ...{ model: 'qwen3:0.6b', text: 'When do the tomatoes on the balcony need water in a hot week?' },
})
while ((await chats.get(`/chats/${chat}`)).isWriting) await setTimeout(100)
await chats.post(`/chats/${chat}/messages`, { text: 'markdown' })
await chats.patch('/helper', {
  ...(await chats.get('/helper')).settings,
  ...{ app: 'ollama', model: 'qwen3:0.6b', everyone: false, roleIds: ['member'] },
})
/** What the helper has said, so that every view shows the same. */
const { id: helped } = await chats.post('/helper/chats', {
  text: 'Use the tool ollama__model_delete with {"name":"qwen3:0.6b"}',
})
while ((await chats.get(`/chats/${helped}`)).isWriting) await setTimeout(100)
const all = [
  '/',
  '/apps',
  '/add',
  '/add/immich',
  '/a/jellyfin',
  '/a/jellyfin/settings',
  '/a/wiki',
  '/a/ollama',
  '/a/ollama/chat/one',
  '/a/ollama/models',
  '/a/ollama/models/qwen3:0.6b',
  '/a/ollama/models/qwen3:0.6b?try',
  // The tab with this number, counted from one.
  '/a/ollama/settings?tab=6',
  '/a/ollama/settings?tab=7',
  // The same page with the helper beside it.
  '/a/ollama/models?helper=new',
  '/a/ollama/models?helper=earlier',
  '/alerts',
  '/activity',
  '/settings/account',
  '/settings/appearance',
  '/settings/sidebar',
  '/settings/users',
  '/settings/users/anna',
  '/settings/groups',
  '/settings/roles',
  '/settings/providers',
  '/settings/networks',
  '/settings/defaults',
  '/settings/helper',
  '/settings/backup',
  '/settings/update',
  '/settings/about',
  '/sign-in',
  '/nothing-here',
]
/** A sidebar that somebody has made their own. */
const arranged = {
  railNames: true,
  railGroups: [
    { id: 'own-house', name: 'Everything about the house and the garden', icon: 'home' },
  ],
  ownApps: { paperless: { name: 'Letters', group: 'own-house' }, nginx: { group: 'own-house' } },
  railPins: ['jellyfin'],
  homes: [{ id: 'own-lab', name: 'Lab', widgets: [] }],
  widgets: [
    { id: 'favourites', size: { w: 4, h: 1 } },
    {
      ...{ id: 'note:1', size: { w: 2, h: 2 } },
      settings: { title: 'Router', text: 'Behind the shelf.\nRestart: hold for ten seconds.' },
    },
    {
      ...{ id: 'bookmarks:1', size: { w: 2, h: 1 } },
      settings: { links: [{ name: 'Manual', url: 'https://example.org/' }] },
    },
    { id: 'actions', size: { w: 1, h: 1 } },
  ],
}
const views = [
  { name: 'en-1024', width: 1024, height: 768 },
  { name: 'en-1440', width: 1440, height: 900 },
  { name: 'en-1920', width: 1920, height: 1080 },
  { name: 'de-1440', width: 1440, height: 900, look: { language: 'de' } },
  { name: 'compact', width: 1440, height: 900, look: { density: 'compact' } },
  { name: 'extra-compact', width: 1440, height: 900, look: { density: 'extra-compact' } },
  { name: 'yellow', width: 1440, height: 900, look: { accent: 'yellow', ...arranged } },
  { name: 'bright', width: 1440, height: 900, look: { background: 'wings', accent: 'cyan' } },
]

/* global document, getComputedStyle -- measure runs in the page */
const measure = () => {
  const problems = []
  const { scrollWidth, clientWidth } = document.documentElement
  if (scrollWidth > clientWidth) problems.push(`page is ${scrollWidth - clientWidth}px too wide`)
  for (const element of document.querySelectorAll('body *')) {
    const text = [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim())
    if (!text || element.closest('.visuallyHidden, [aria-hidden="true"], svg, .cm-editor')) continue
    // Base UI keeps a hidden "x" in every meter.
    if (element.closest('[role="meter"]') && element.textContent === 'x') continue
    const style = getComputedStyle(element)
    const cut = element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0
    if (cut && style.overflowX !== 'visible' && style.overflowX !== 'auto') {
      problems.push(`cut off: "${element.textContent.trim().slice(0, 50)}"`)
    }
  }
  return problems
}

const wanted = process.argv.slice(2)
const pages = wanted.length > 0 ? wanted : all
const system = '/usr/bin/chromium'
const browser = await chromium.launch(existsSync(system) ? { executablePath: system } : {})
const nameOf = (path) =>
  path
    .replace(/\?(helper|tab)=/, '-$1-')
    .replace('?try', '-try')
    .replace(/\?.*/, '')
    .replace(/^\//, '')
    .replaceAll('/', '-') || 'home'
const found = []

async function look({ name, width, height, look: chosen }) {
  const options = { viewport: { width, height }, locale: 'en-GB' }
  const inside = await browser.newContext({
    ...options,
    storageState: family.marco.client.state(),
  })
  const outside = await browser.newContext(options)
  for (const context of [inside, outside]) {
    await context.addInitScript((value) => {
      localStorage.setItem('let-there-be.preferences', JSON.stringify(value))
    }, chosen ?? {})
    // Several views at a time, all of the same person: each gets its own look, the server none.
    await context.route('**/api/session', async (route) => {
      const answer = await route.fetch()
      const state = await answer.json()
      const { language = 'en', ...own } = chosen ?? {}
      if (state.me) Object.assign(state.me, { language })
      if (state.me) state.me.preferences.own = own
      await route.fulfill({ response: answer, json: state })
    })
    context.on('console', (message) => {
      if (message.type() === 'error') found.push([path, name, message.text().slice(0, 160)])
    })
    context.on('request', (request) => {
      const url = request.url()
      const own = url.startsWith(base) || url === family.neighbour.at('wiki')
      if (!own && /^(http|ws)/.test(url)) {
        found.push([path, name, `asked another server: ${url}`])
      }
    })
  }
  const pageOf = { inside: await inside.newPage(), outside: await outside.newPage() }
  let path = ''
  for (path of pages) {
    const page = path === '/sign-in' ? pageOf.outside : pageOf.inside
    await page.goto(
      base +
        path
          .replace('/users/anna', `/users/${family.anna.id}`)
          .replace('/chat/one', `/chat/${chat}`),
    )
    await page.locator('h1').first().waitFor()
    const helper = /\?helper=(\w+)/.exec(path)?.[1]
    if (helper) {
      await page.keyboard.press('Control+j')
      await page.locator('aside textarea').waitFor()
      if (helper === 'earlier') {
        await page.locator('aside:has(textarea) [aria-haspopup=menu]').click()
        await page.getByRole('menuitem').first().click()
        await page.locator('aside:has(textarea) ol').waitFor()
      }
    }
    if (path.endsWith('?try')) {
      // After "Try it", because both are at the end of the page's head.
      await page.locator('header button:not([aria-label])').first().click()
      await page.getByRole('dialog').getByRole('textbox').first().fill('The capital of France is')
      await page.keyboard.press('Tab')
      await page.locator('[role=dialog] button[type=submit]').click()
      await page.locator('[role=dialog] [role=status]').waitFor()
      // Each one leaves the list when it is open.
      const closed = page.locator('[role=dialog] button[aria-expanded=false]')
      while ((await closed.count()) > 0) await closed.first().click()
    }
    const tab = /\?tab=(\d+)/.exec(path)?.[1]
    if (tab) {
      await page
        .getByRole('tab')
        .nth(Number(tab) - 1)
        .click()
    }
    await page.waitForTimeout(tab ? 1000 : 350)
    await page.screenshot({ path: `.review/look/${nameOf(path)}/${name}.png` })
    for (const problem of await page.evaluate(measure)) found.push([path, name, problem])
  }
  await inside.close()
  await outside.close()
}

for (const path of pages) await mkdir(`.review/look/${nameOf(path)}`, { recursive: true })
const queue = [...views]
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let view = queue.shift(); view; view = queue.shift()) await look(view)
  }),
)
await browser.close()
await family.close()
await ollama.close()

const cell = { width: 960, height: 600 }
for (const path of pages) {
  const pictures = await Promise.all(
    views.map(async ({ name }, index) => ({
      input: await sharp(`.review/look/${nameOf(path)}/${name}.png`)
        .resize({ ...cell, fit: 'contain', background: '#555555' })
        .toBuffer(),
      left: (index % 2) * (cell.width + 8),
      top: Math.floor(index / 2) * (cell.height + 8),
    })),
  )
  await sharp({
    create: {
      width: 2 * cell.width + 8,
      height: 4 * (cell.height + 8),
      channels: 3,
      background: '#555555',
    },
  })
    .composite(pictures)
    .png()
    .toFile(`.review/look/${nameOf(path)}.png`)
}
for (const line of found) console.log(line.join('  |  '))
console.log(
  `${String(pages.length)} pages in ${String(views.length)} views, ${String(found.length)} findings`,
)

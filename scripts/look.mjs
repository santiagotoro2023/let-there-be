// Pictures of pages in every view that let-there-be-check asks for, and what an eye misses:
// text that is cut off, pages that scroll sideways, errors, requests to other servers.
//
//   node scripts/look.mjs                 all pages (needs pnpm dev)
//   node scripts/look.mjs /a/nginx /apps  only these
//
// Pictures go to .review/look/<page>/<view>.png, one sheet per page to .review/look/<page>.png.
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const base = 'http://localhost:5173'
const all = [
  '/',
  '/apps',
  '/add',
  '/add/immich',
  '/a/jellyfin',
  '/a/immich/settings',
  '/a/proxmox',
  '/a/proxmox/vm/102',
  '/a/nginx',
  '/a/nginx/site/films.example.ch',
  '/a/paperless?view=all',
  '/a/paperless/document/241?view=inbox',
  '/a/ollama',
  '/a/ollama/chat/backup',
  '/lab/hosts',
  '/lab/map',
  '/alerts',
  '/activity',
  '/settings/appearance',
  '/settings/users',
  '/settings/users/anna',
  '/settings/roles',
  '/settings/networks',
  '/settings/about',
  '/sign-in',
  '/setup/host',
  '/nothing-here',
]
const views = [
  { name: 'en-1024', width: 1024, height: 768 },
  { name: 'en-1440', width: 1440, height: 900 },
  { name: 'en-1920', width: 1920, height: 1080 },
  { name: 'de-1440', width: 1440, height: 900, look: { language: 'de' } },
  { name: 'compact', width: 1440, height: 900, look: { density: 'compact' } },
  { name: 'extra-compact', width: 1440, height: 900, look: { density: 'extra-compact' } },
  { name: 'yellow', width: 1440, height: 900, look: { accent: 'yellow' } },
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
const nameOf = (path) => path.replace(/\?.*/, '').replace(/^\//, '').replaceAll('/', '-') || 'home'
const found = []

async function look({ name, width, height, look: chosen }) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'en-GB' })
  await context.addInitScript((value) => {
    localStorage.setItem('let-there-be.preferences', JSON.stringify(value))
  }, chosen ?? {})
  const page = await context.newPage()
  let path = ''
  page.on('console', (message) => {
    if (message.type() === 'error') found.push([path, name, message.text().slice(0, 160)])
  })
  page.on('request', (request) => {
    const url = request.url()
    if (!url.startsWith(base) && /^(http|ws)/.test(url) && !url.startsWith('ws://localhost')) {
      found.push([path, name, `asked another server: ${url}`])
    }
  })
  for (path of pages) {
    await page.goto(base + path)
    await page.locator('h1').first().waitFor()
    await page.waitForTimeout(350)
    await page.screenshot({ path: `.review/look/${nameOf(path)}/${name}.png` })
    for (const problem of await page.evaluate(measure)) found.push([path, name, problem])
  }
  await context.close()
}

for (const path of pages) await mkdir(`.review/look/${nameOf(path)}`, { recursive: true })
const queue = [...views]
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let view = queue.shift(); view; view = queue.shift()) await look(view)
  }),
)
await browser.close()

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

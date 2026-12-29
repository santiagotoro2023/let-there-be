// Measures the speed limits of docs/UX.md section 5 on the production build.
// Usage: pnpm build && node scripts/speed.mjs
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'

const web = fileURLToPath(new URL('../apps/web/', import.meta.url))
const address = 'http://localhost:4174'
const rounds = 7
const server = spawn(
  'node_modules/.bin/vite',
  ['preview', '--port', '4174', '--strictPort', '--logLevel', 'error'],
  { cwd: web, stdio: 'inherit' },
)
const middle = (values) => values.toSorted((one, other) => one - other)[Math.floor(rounds / 2)]
let failed = false
const report = (what, value, limit, unit) => {
  const good = value <= limit
  failed ||= !good
  console.log(`${good ? 'ok ' : 'BAD'}  ${what}: ${Math.round(value)} ${unit}, limit ${limit}`)
}

/** From the event until the first picture in which `ready` holds. */
const untilSeen = (page, start, ready) =>
  page.evaluate(
    async ([startText, readyText]) => {
      const begin = new Function(startText)
      const isReady = new Function(`return ${readyText}`)
      const from = performance.now()
      begin()
      while (!isReady()) await new Promise((done) => globalThis.requestAnimationFrame(done))
      await new Promise((done) => globalThis.requestAnimationFrame(done))
      return performance.now() - from
    },
    [start, ready],
  )

const browser = await chromium.launch({ executablePath: '/usr/bin/chromium' })
try {
  for (let i = 0; i < 50; i += 1) {
    const up = await fetch(address).then(
      () => true,
      () => false,
    )
    if (up) break
    await new Promise((done) => setTimeout(done, 100))
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const times = { first: [], known: [], search: [], click: [] }
  let scripts = []
  for (let i = 0; i < rounds; i += 1) {
    const page = await context.newPage()
    // Every round starts with an empty cache, like the first visit.
    const session = await context.newCDPSession(page)
    await session.send('Network.setCacheDisabled', { cacheDisabled: true })
    await page.goto(address)
    await page.getByRole('heading', { level: 1 }).waitFor()
    times.first.push(
      await page.evaluate(
        // The heading can stand in the page before the browser has painted it.
        () =>
          new Promise((done) => {
            new globalThis.PerformanceObserver((list) => {
              const [paint] = list.getEntriesByName('first-contentful-paint')
              if (paint) done(paint.startTime)
            }).observe({ type: 'paint', buffered: true })
          }),
      ),
    )
    scripts = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter(({ name }) => name.endsWith('.js'))
        .map(({ name }) => new URL(name).pathname),
    )
    // The other pages follow in the background after a second (apps/web/src/app/router.tsx).
    if ((await page.evaluate(() => performance.now())) > 1000) throw new Error('Too slow to count.')
    times.known.push(
      await untilSeen(
        page,
        `document.querySelector('nav a[href="/alerts"]').click()`,
        `document.querySelector('h1')?.textContent === 'Alerts'`,
      ),
    )
    times.click.push(
      await untilSeen(
        page,
        `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`,
        `document.querySelector('[role="combobox"]') !== null`,
      ),
    )
    times.search.push(
      await untilSeen(
        page,
        `const field = document.querySelector('input[role="combobox"]')
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'users')
         field.dispatchEvent(new Event('input', { bubbles: true }))`,
        `document.querySelector('[role="option"]')?.textContent.includes('Users')`,
      ),
    )
    await page.close()
  }
  report('first content after opening', middle(times.first), 1000, 'ms')
  report('page change, data known', middle(times.known), 100, 'ms')
  report('reaction to a shortcut', middle(times.click), 100, 'ms')
  report('search, pages and actions', middle(times.search), 150, 'ms')
  const sizeOf = (paths) =>
    paths.reduce((sum, path) => sum + gzipSync(readFileSync(`${web}dist${path}`)).length, 0) / 1024
  // The chart of Home is loaded once the page stands. Its place is kept free until then.
  const isChart = (path) => path.includes('/Chart-')
  report(
    'JavaScript of the first page, compressed',
    sizeOf(scripts.filter((path) => !isChart(path))),
    250,
    'KB',
  )
  console.log(`     and afterwards the chart: ${Math.round(sizeOf(scripts.filter(isChart)))} KB`)
  const largest = readdirSync(`${web}dist/assets`)
    .filter((name) => name.endsWith('.js'))
    .map((name) => [name, gzipSync(readFileSync(`${web}dist/assets/${name}`)).length / 1024])
    .toSorted((one, other) => other[1] - one[1])
    .slice(0, 5)
  console.log(
    'Largest files:',
    largest.map(([name, kb]) => `${name} ${Math.round(kb)} KB`).join(', '),
  )
} finally {
  await browser.close()
  server.kill()
}
if (failed) process.exitCode = 1

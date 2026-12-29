// The three walks of docs/UX.md section 4, with numbers, against a real server.
// Usage: node scripts/walks.mjs [new|owner|guest|member]
// Pictures of every step: .review/walks/
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import build from '../tests/build.ts'
import { codeOf, openFamily, openHouse } from '../tests/house.ts'

const review = fileURLToPath(new URL('../.review/walks/', import.meta.url))
mkdirSync(review, { recursive: true })
const wanted = process.argv.slice(2)

// Seconds a practised hand needs, from the keystroke-level model of Card, Moran and Newell. An
// estimate: only a real person shows where somebody hesitates.
const hand = { click: 1.3, key: 0.28, think: 1.35 }

function walker(page, name) {
  const count = { steps: 0, seconds: 0 }
  let longest = 0
  const act = async (what, seconds, run) => {
    const start = performance.now()
    await run()
    const waited = performance.now() - start
    longest = Math.max(longest, waited)
    count.steps += 1
    count.seconds += seconds + hand.think + waited / 1000
    await page.waitForTimeout(300)
    await page.screenshot({
      path: `${review}${name}-${String(count.steps).padStart(2, '0')}.png`,
    })
  }
  const named = (role, of) =>
    page.getByRole(role, { name: of, exact: typeof of === 'string' }).first()
  return {
    page,
    click: (role, of) => act(of, hand.click, () => named(role, of).click()),
    press: (keys) => act(keys, hand.key, () => page.keyboard.press(keys)),
    type: (text) => act(text, text.length * hand.key, () => page.keyboard.type(text)),
    fill: (label, text) =>
      act(label, hand.click + text.length * hand.key, () =>
        page.getByLabel(label, { exact: true }).fill(text),
      ),
    title: (text) =>
      page.getByRole('heading', { level: 1, name: text, exact: true }).waitFor({ timeout: 40_000 }),
    see: (text) => page.getByText(text).first().waitFor(),
    result: () =>
      `${name}: ${count.steps} steps, about ${Math.round(count.seconds)} s by hand, longest wait ${Math.round(longest)} ms`,
  }
}

build()
const [family, empty] = await Promise.all([openFamily(), openHouse()])
/** Who takes the walk. Nobody: the first day. */
const people = { owner: family.marco, guest: family.nina, member: family.anna }

const walks = {
  /** Has Jellyfin already and wants it here. */
  async new(walk) {
    await walk.page.goto(empty.address)
    await walk.title('Which language?')
    await walk.fill('Setup code', empty.setupCode)
    await walk.press('Enter')
    await walk.fill('Name', 'Sam')
    await walk.fill('Password', 'lampe regnet leise')
    await walk.press('Enter')
    await walk.click('radio', /Authenticator app/)
    const key = await walk.page.getByLabel('Key', { exact: true }).inputValue()
    await walk.fill('Code', codeOf(key.replaceAll(' ', '')))
    await walk.click('checkbox', 'I have saved them')
    await walk.click('button', 'Next')
    await walk.title('How should it look?')
    await walk.click('button', 'Next')
    await walk.click('button', 'Skip tour')
    await walk.click('link', 'Connect an app')
    await walk.click('link', /Jellyfin/)
    await walk.click('button', 'I already have it')
    await walk.fill('Address', family.neighbour.at('films'))
    await walk.press('Enter')
    await walk.see('Who may use it')
    await walk.click('button', 'Add')
    await walk.title('Jellyfin')
  },
  /** Keyboard only: an app, its settings, a person. */
  async owner(walk) {
    await walk.page.goto(family.address)
    await walk.title('Everything is running.')
    const search = async (words) => {
      await walk.press('Control+k')
      await walk.type(words)
      await walk.press('Enter')
    }
    await search('proxm')
    await walk.title('Proxmox')
    await search('jellyfin set')
    await walk.title('Settings of Jellyfin')
    await search('users')
    await walk.title('Users')
  },
  /** The films. */
  async guest(walk) {
    await walk.page.goto(family.address)
    await walk.click('link', 'Jellyfin')
    await walk.title('Jellyfin')
  },
  /** The documents. */
  async member(walk) {
    await walk.page.goto(family.address)
    await walk.title('Everything is running.')
    await walk.press('Control+k')
    await walk.type('paper')
    await walk.press('Enter')
    await walk.title('Paperless-ngx')
  },
}

/** What nobody without the keys to the house should read. */
const forbidden = /server|\bhost|proxmox|nginx|container|\bVM\b|memory|processor|version|\blog\b/i

const browser = await chromium.launch({ executablePath: '/usr/bin/chromium' })
let failed = false
await Promise.all(
  Object.entries(walks)
    .filter(([name]) => !wanted.length || wanted.includes(name))
    .map(async ([name, run]) => {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        storageState: people[name]?.client.state() ?? { cookies: [], origins: [] },
      })
      page.setDefaultTimeout(8000)
      page.on('console', (message) => {
        if (message.type() !== 'error') return
        // The page then loads itself once more, with the new app among the allowed ones.
        if (message.text().includes('"frame-src')) return
        failed = true
        console.log(`${name}: ${message.text().slice(0, 200)}`)
      })
      const walk = walker(page, name)
      try {
        await run(walk)
        if (name === 'guest' || name === 'member') {
          for (const path of ['/', '/alerts', '/activity', '/settings', '/a/jellyfin']) {
            await page.goto(family.address + path)
            await page.getByRole('heading', { level: 1 }).first().waitFor()
            const found = forbidden.exec(await page.locator('body').innerText())
            if (found) {
              failed = true
              console.log(`${name}: "${found[0]}" on ${path}`)
            }
          }
        }
        console.log(walk.result())
      } catch (error) {
        failed = true
        console.log(`${name}: stuck after ${walk.result()}\n${error.message.slice(0, 300)}`)
        await page.screenshot({ path: `${review}${name}-stuck.png` })
      }
      await page.close()
    }),
)
await browser.close()
await Promise.all([family.close(), empty.close()])
if (failed) process.exitCode = 1

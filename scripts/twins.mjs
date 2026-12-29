// Lays our twin pages over the reference pictures and measures both in the same places.
// Needs `pnpm dev` and the pictures in reference/. Usage: node scripts/twins.mjs [number ...]
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const folder = (path) => fileURLToPath(new URL(path, import.meta.url))
const reference = folder('../reference/')
const review = folder('../.review/twins/')
mkdirSync(review, { recursive: true })

/** Largest difference in CSS pixels (docs/PHASES.md, phase 1, point 5). */
const tolerance = 2

// `at` is where our window's corner lies in the reference picture, in its pixels.
// A line: what, along which axis, [left, top, width, height] in the picture, and how much
// brightness counts as ink. The logo is our own, so the rail is measured below it. Only the start of each run is compared, because the texts differ.
const twins = [
  {
    number: 1,
    file: '01-shell-chats.png',
    scale: 1.25,
    window: [1871, 1085],
    at: [6, 4],
    lines: [
      ['rail', 'y', [42, 80, 28, 420], 80],
      ['panel title and action', 'y', [146, 20, 60, 145], 40],
      ['selected card', 'y', [330, 285, 20, 50], 16],
      ['tool buttons', 'x', [408, 55, 20, 16], 7],
      ['tab', 'y', [560, 14, 12, 40], 8],
      ['line below the tabs', 'y', [900, 64, 100, 12], 8],
      ['composer', 'y', [1450, 1215, 30, 100], 5],
      ['send button', 'y', [1984, 1232, 3, 52], 60],
      ['send button across', 'x', [1970, 1250, 12, 20], 60],
    ],
  },
  {
    number: 2,
    file: '02-page-agents.png',
    scale: 1.25,
    window: [1870, 1084],
    at: [-1, -2],
    lines: [
      ['rail', 'y', [28, 72, 44, 418], 80],
      ['title, sections and tile', 'y', [416, 20, 30, 190], 40],
      ['buttons', 'y', [1980, 60, 6, 20], 8],
      ['right end of the buttons', 'x', [1990, 80, 60, 24], 10],
      ['card', 'y', [700, 215, 40, 140], 4],
      ['card across', 'x', [370, 300, 40, 10], 4],
    ],
  },
  {
    number: 3,
    file: '03-page-connections.png',
    scale: 1.25,
    window: [1870, 1084],
    lines: [
      ['title, tabs and first section', 'y', [47, 10, 24, 280], 40],
      ['search field', 'y', [1200, 130, 20, 40], 14],
      ['sections', 'y', [47, 640, 12, 40], 60],
      ['cards', 'y', [34, 290, 8, 420], 4],
      ['third section', 'y', [47, 940, 12, 40], 60],
      ['logo tile', 'x', [40, 340, 60, 40], 8],
      ['second column', 'x', [880, 340, 80, 40], 8],
    ],
  },
  {
    number: 4,
    file: '04-page-settings.png',
    scale: 1.25,
    window: [1870, 1084],
    lines: [
      ['title, notice and sections', 'y', [140, 30, 14, 400], 40],
      ['icons', 'y', [134, 430, 22, 300], 40],
      ['row titles', 'y', [170, 425, 8, 30], 90],
      ['search field', 'y', [1080, 25, 10, 60], 14],
      ['notice', 'y', [112, 150, 10, 40], 3],
      ['cards', 'y', [118, 395, 10, 700], 4],
      ['chevron', 'x', [1200, 440, 50, 30], 30],
    ],
  },
  {
    number: 5,
    file: '05-page-appearance.png',
    scale: 0.777,
    window: [1870, 1084],
    lines: [
      ['title', 'y', [52, 10, 60, 60], 60],
      ['search field', 'y', [400, 74, 20, 44], 14],
      ['first card', 'y', [36, 146, 8, 30], 4],
      ['third section', 'y', [36, 612, 8, 30], 4],
      ['lines between the rows', 'y', [420, 200, 12, 110], 5],
      ['swatches', 'x', [440, 262, 48, 4], 30],
      ['left edges of the tiles', 'x', [495, 306, 10, 30], 14],
      ['pictures', 'y', [130, 414, 20, 40], 8],
      ['pictures across', 'x', [110, 480, 48, 60], 8],
      ['second card', 'y', [560, 640, 12, 120], 8],
    ],
  },
  {
    number: 6,
    file: '06-empty-state.png',
    scale: 0.5294,
    window: [1870, 1084],
    lines: [
      ['title and card', 'y', [54, 10, 10, 40], 60],
      ['button', 'y', [357, 100, 5, 30], 20],
    ],
  },
]

async function grey(picture, [left, top, width, height]) {
  const data = await sharp(picture)
    .removeAlpha()
    .greyscale()
    .extract({ left, top, width, height })
    .extractChannel(0)
    .raw()
    .toBuffer()
  return { data, width, height }
}

/** Where ink begins along one axis. Ink is what differs from the first row or column. */
async function starts(picture, axis, region, threshold) {
  const { data, width, height } = await grey(picture, region)
  const [length, depth] = axis === 'x' ? [width, height] : [height, width]
  const at = (i, j) => data[axis === 'x' ? j * width + i : i * width + j]
  const ground = at(0, 0)
  const found = []
  let last = -9
  for (let i = 0; i < length; i += 1) {
    let most = 0
    for (let j = 0; j < depth; j += 1) most = Math.max(most, Math.abs(at(i, j) - ground))
    if (most <= threshold) continue
    if (i - last > 3) found.push(i)
    last = i
  }
  return found.map((i) => i + (axis === 'x' ? region[0] : region[1]))
}

/** The first bright pixels of the page title: where a picture without a frame is laid on. */
async function corner(picture, region) {
  const x = (await starts(picture, 'x', region, 150))[0]
  const y = (await starts(picture, 'y', region, 150))[0]
  return [x, y]
}

const wanted = process.argv.slice(2).map(Number)
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium' })
let failed = 0

for (const twin of twins.filter(({ number }) => !wanted.length || wanted.includes(number))) {
  const original = reference + twin.file
  const { width, height } = await sharp(original).metadata()
  const [w, h] = twin.window
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: twin.scale,
  })
  const page = await context.newPage()
  await page.goto(`http://localhost:5173/dev/twins/${twin.number}`)
  await page.locator('canvas').first().waitFor()
  // The send button shows its normal state only when there is something to send.
  if (twin.number === 1) {
    const message = page.getByRole('textbox', { name: 'Message' })
    await message.fill('And the pots?')
    await message.blur()
  }
  await page.waitForTimeout(600)
  const shot = await page.screenshot()
  let at = twin.at
  if (!at) {
    const box = await page.getByRole('heading', { level: 1 }).boundingBox()
    const s = twin.scale
    const inOurs = await corner(shot, [
      Math.round((box.x - 6) * s),
      Math.round((box.y - 4) * s),
      Math.round(60 * s),
      Math.round(box.height * s),
    ])
    const inTheirs = await corner(original, twin.number === 4 ? [138, 20, 40, 76] : [30, 6, 60, 70])
    // The text cursor stands before the title in reference/04, so its left edge is taken from below.
    if (twin.number === 4) inTheirs[0] = 136
    at = [inTheirs[0] - inOurs[0], inTheirs[1] - inOurs[1]]
  }

  // Our picture, moved so that both windows lie on top of each other.
  const size = await sharp(shot).metadata()
  const cut = { left: Math.max(0, -at[0]), top: Math.max(0, -at[1]) }
  const put = { left: Math.max(0, at[0]), top: Math.max(0, at[1]) }
  const part = {
    width: Math.min(size.width - cut.left, width - put.left),
    height: Math.min(size.height - cut.top, height - put.top),
  }
  const piece = await sharp(shot)
    .extract({ ...cut, ...part })
    .png()
    .toBuffer()
  const ours = await sharp({ create: { width, height, channels: 3, background: '#000000' } })
    .composite([{ input: piece, ...put }])
    .png()
    .toBuffer()
  await sharp(ours).toFile(`${review}${twin.number}-ours.png`)
  await sharp(original)
    .removeAlpha()
    .composite([{ input: ours, blend: 'difference' }])
    .png()
    .toFile(`${review}${twin.number}-difference.png`)
  await sharp({ create: { width, height: height * 2 + 12, channels: 3, background: '#808080' } })
    .composite([
      { input: await sharp(original).removeAlpha().png().toBuffer(), left: 0, top: 0 },
      { input: ours, left: 0, top: height + 12 },
    ])
    .png()
    .toFile(`${review}${twin.number}-beside.png`)

  console.log(`\n${twin.file}`)
  for (const [what, axis, region, threshold] of twin.lines) {
    const theirs = await starts(original, axis, region, threshold)
    const mine = await starts(ours, axis, region, threshold)
    const offsets = theirs.map((value, i) => ((mine[i] ?? Number.NaN) - value) / twin.scale)
    const good =
      theirs.length === mine.length && offsets.every((offset) => Math.abs(offset) <= tolerance)
    if (!good) failed += 1
    console.log(
      `${good ? 'ok  ' : 'BAD '} ${what}: ${offsets.map((offset) => offset.toFixed(1)).join(' ')}` +
        (good ? '' : `\n       theirs ${theirs.join(' ')}\n       ours   ${mine.join(' ')}`),
    )
  }
  await context.close()
}
await browser.close()
if (failed) {
  console.log(`\n${failed} lines are more than ${tolerance}px apart.`)
  process.exitCode = 1
}

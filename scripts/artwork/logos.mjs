// Shows the logo candidates in the sizes that matter. Usage: node scripts/artwork/logos.mjs
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const folder = fileURLToPath(new URL('./logos/', import.meta.url))
const review = fileURLToPath(new URL('../../.review/logos/', import.meta.url))
mkdirSync(review, { recursive: true })

const sizes = [168, 84, 56, 28, 16]
const accents = [
  ['#6d28d9', '#f2f2f2'],
  ['#0000f2', '#f2f2f2'],
  ['#00f279', '#0b0b24'],
  ['#f2f2f2', '#05050c'],
]
const rowHeight = 220
const gap = 28

for (const file of readdirSync(folder)) {
  const mark = /<path.*\/>/.exec(readFileSync(folder + file, 'utf8'))?.[0]
  if (!mark) throw new Error(`${file} holds no path`)
  let drawing = ''
  accents.forEach(([field, light], row) => {
    let x = gap
    for (const height of sizes) {
      const width = (height * 20) / 28
      const y = row * rowHeight + (rowHeight - height) / 2
      drawing += `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 20 28"><rect width="20" height="28" rx="2" fill="${field}"/><g fill="${light}">${mark}</g></svg>`
      x += width + gap
    }
  })
  const width = sizes.reduce((sum, height) => sum + (height * 20) / 28 + gap, gap)
  const page = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${accents.length * rowHeight}"><rect width="100%" height="100%" fill="#0e0e1b"/>${drawing}</svg>`
  await sharp(Buffer.from(page))
    .png()
    .toFile(`${review}${file.replace('.svg', '.png')}`)
}

// Shows the logo in the sizes and colours that matter. Usage: node scripts/artwork/logos.mjs
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const folder = fileURLToPath(new URL('./logos/', import.meta.url))
const review = fileURLToPath(new URL('../../.review/logos/', import.meta.url))
mkdirSync(review, { recursive: true })

const sizes = [168, 84, 56, 36, 32, 24, 16]
const accents = [
  ['#6d28d9', '#f2f2f2'],
  ['#0000f2', '#f2f2f2'],
  ['#00f279', '#0b0b24'],
  ['#f2f2f2', '#05050c'],
]
const rowHeight = 200
const gap = 28

for (const file of readdirSync(folder)) {
  const original = readFileSync(folder + file, 'utf8')
  let drawing = ''
  accents.forEach(([field, light], row) => {
    const colored = original.replace(/#f2f2f2/g, light).replace(/#6d28d9/g, field)
    let x = gap
    for (const size of sizes) {
      const y = row * rowHeight + (rowHeight - size) / 2
      drawing += colored.replace(
        '<svg ',
        `<svg x="${x}" y="${y}" width="${size}" height="${size}" `,
      )
      x += size + gap
    }
  })
  const width = sizes.reduce((sum, size) => sum + size + gap, gap)
  const page = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${accents.length * rowHeight}"><rect width="100%" height="100%" fill="#0e0e1b"/>${drawing}</svg>`
  await sharp(Buffer.from(page))
    .png()
    .toFile(`${review}${file.replace('.svg', '.png')}`)
}

// Shows all pictures in one accent, as the app colours them. Usage: node scripts/artwork/preview.mjs [#hex]
import { mkdirSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { rgbBytes } from '../../apps/web/src/art/colour.ts'
import { rampOf } from '../../apps/web/src/art/ramp.ts'

const accent = process.argv[2] ?? '#6d28d9'
const pictures = fileURLToPath(new URL('../../apps/web/src/art/pictures/', import.meta.url))
const review = fileURLToPath(new URL('../../.review/artwork/', import.meta.url))
mkdirSync(review, { recursive: true })

const ramp = rampOf(accent)
const table = Array.from({ length: 256 }, (_, i) => rgbBytes(ramp(i / 255)))

async function coloured(file, width, height) {
  const { data, info } = await sharp(file)
    .resize(width, height)
    .greyscale()
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const out = Buffer.alloc(info.width * info.height * 3)
  data.forEach((value, i) => out.set(table[value], i * 3))
  const raw = { width: info.width, height: info.height, channels: 3 }
  return sharp(out, { raw }).png().toBuffer()
}

const files = readdirSync(pictures).filter((name) => !name.includes('-small'))
const columns = 4
for (const [name, suffix, w, h] of [
  ['full', '', 480, 270],
  ['small', '-small', 210, 310],
]) {
  const tiles = await Promise.all(
    files.map((file) => coloured(`${pictures}${file.replace('.webp', `${suffix}.webp`)}`, w, h)),
  )
  const perRow = name === 'small' ? 9 : columns
  await sharp({
    create: {
      width: perRow * (w + 8),
      height: Math.ceil(tiles.length / perRow) * (h + 8),
      channels: 3,
      background: '#333333',
    },
  })
    .composite(
      tiles.map((input, i) => ({
        input,
        left: (i % perRow) * (w + 8),
        top: Math.floor(i / perRow) * (h + 8),
      })),
    )
    .png()
    .toFile(`${review}${name}.png`)
}
console.log(files.join(' '))

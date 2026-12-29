// Makes the still grain on rail and panel (DESIGN.md section 9). Usage: node scripts/artwork/grain.mjs
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const size = 128
// Of 255. Light and dark specks cancel out, so the panel keeps its colour. Measured in reference/01.
const light = 6
const dark = 60

// The same tile on every run.
let state = 20261229
function next() {
  state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0
  return ((state >>> 8) & 0xffff) / 0xffff
}

const pixels = Buffer.alloc(size * size * 4)
for (let i = 0; i < size * size; i += 1) {
  // Two throws added together: mostly faint, seldom strong, as in film.
  const value = next() + next() - 1
  pixels.set(value > 0 ? [242, 242, 242, value * light] : [0, 0, 0, -value * dark], i * 4)
}
const file = fileURLToPath(new URL('../../apps/web/src/art/grain.png', import.meta.url))
await sharp(pixels, { raw: { width: size, height: size, channels: 4 } })
  .png({ compressionLevel: 9 })
  .toFile(file)

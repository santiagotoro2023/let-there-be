// Builds the background pictures from museum photographs (DESIGN.md section 9).
// Usage: node scripts/artwork/build.mjs [id ...]
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const originals = here('./originals/')
const target = here('../../apps/web/src/art/pictures/')
const width = 2560
const height = 1440

const sources = JSON.parse(readFileSync(here('./sources.json'), 'utf8'))
const wanted = process.argv.slice(2)
mkdirSync(originals, { recursive: true })
mkdirSync(target, { recursive: true })

async function original({ id, image, sha256 }) {
  const file = `${originals}${id}.jpg`
  if (!existsSync(file)) {
    const answer = await fetch(image, { signal: AbortSignal.timeout(40_000) })
    if (!answer.ok) throw new Error(`${id}: ${answer.status} from ${image}`)
    writeFileSync(file, Buffer.from(await answer.arrayBuffer()))
  }
  const bytes = readFileSync(file)
  const found = createHash('sha256').update(bytes).digest('hex')
  if (sha256 && sha256 !== found) throw new Error(`${id}: the original has changed (${found})`)
  return { bytes, sha256: found }
}

const clamp = (value) => Math.min(1, Math.max(0, value))
const smooth = (from, to, value) => {
  const t = clamp((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** The same grain on every run, so that a rebuild gives the same file. */
function noise(seed) {
  let state = seed
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0
    return ((state >>> 8) & 0xffff) / 0xffff - 0.5
  }
}

/**
 * Finds a museum's plain backdrop: everything that can be reached from the edge of the picture
 * without crossing an outline. Returns 1 for the subject and 0 for the backdrop, with a soft edge.
 */
async function subjectMask(grey, w, h, { tolerance, edges, spread = 46, holes = [], keep }) {
  const calm = await sharp(grey, { raw: { width: w, height: h, channels: 1 } })
    .blur(1.2)
    .extractChannel(0)
    .raw()
    .toBuffer()
  // The backdrop's own brightness, row by row, taken from both edges. A smooth part of the subject
  // that touches the backdrop without a clear outline differs from it and stays.
  const rows = (x) => {
    const column = Float32Array.from({ length: h }, (_, y) => calm[y * w + x])
    return column.map((_, y) => {
      const near = column.subarray(Math.max(0, y - 20), Math.min(h, y + 21))
      return near.reduce((sum, value) => sum + value, 0) / near.length
    })
  }
  const [leftEdge, rightEdge] = [rows(3), rows(w - 4)]
  const backdrop = (at) => {
    const y = Math.floor(at / w)
    const share = (at % w) / w
    return leftEdge[y] * (1 - share) + rightEdge[y] * share
  }
  const seen = new Uint8Array(w * h)
  const queue = []
  const start = (x, y) => {
    const at = y * w + x
    if (!seen[at]) {
      seen[at] = 1
      queue.push(at)
    }
  }
  for (let x = 0; x < w; x += 1) {
    if (edges.includes('top')) start(x, 0)
    if (edges.includes('bottom')) start(x, h - 1)
  }
  for (let y = 0; y < h; y += 1) {
    if (edges.includes('left')) start(0, y)
    if (edges.includes('right')) start(w - 1, y)
  }
  // Backdrop that the subject encloses, for example between arm and body.
  for (const [x, y] of holes) start(Math.round(x * w), Math.round(y * h))
  while (queue.length > 0) {
    const at = queue.pop()
    const x = at % w
    for (const next of [x > 0 ? at - 1 : -1, x < w - 1 ? at + 1 : -1, at - w, at + w]) {
      if (next < 0 || next >= w * h || seen[next]) continue
      if (Math.abs(calm[next] - calm[at]) > tolerance) continue
      if (Math.abs(calm[next] - backdrop(next)) > spread) continue
      seen[next] = 1
      queue.push(next)
    }
  }
  const mask = Buffer.alloc(w * h)
  for (let i = 0; i < mask.length; i += 1) mask[i] = seen[i] ? 0 : 255
  // A part as bright as the backdrop, which no outline separates from it.
  if (keep) {
    const [x0, y0, x1, y1] = [keep[0] * w, keep[1] * h, keep[2] * w, keep[3] * h].map(Math.round)
    for (let y = y0; y < y1; y += 1) mask.fill(255, y * w + x0, y * w + x1)
  }
  const raw = { raw: { width: w, height: h, channels: 1 } }
  const plain = (picture) => picture.extractChannel(0).raw().toBuffer()
  // Fills narrow gaps where the backdrop leaked into the subject, then softens the edge.
  const wide = await plain(sharp(mask, raw).blur(14))
  for (let i = 0; i < mask.length; i += 1) if (wide[i] > 150) mask[i] = 255
  const soft = await plain(sharp(await plain(sharp(mask, raw).median(7)), raw).blur(2.6))
  // Cuts slightly inside the outline, where the bright backdrop still shines through.
  return soft.map((value) => Math.round(255 * smooth(0.55, 0.98, value / 255)))
}

async function build(source) {
  const { bytes, sha256 } = await original(source)
  const { crop, place, tone, light, mask } = source
  let image = sharp(bytes, { limitInputPixels: false }).rotate()
  if (crop) {
    const { width: w, height: h } = await image.metadata()
    image = sharp(await image.toBuffer()).extract({
      left: Math.round(crop[0] * w),
      top: Math.round(crop[1] * h),
      width: Math.round((crop[2] - crop[0]) * w),
      height: Math.round((crop[3] - crop[1]) * h),
    })
  }
  const { data, info } = await image
    .resize({ height: Math.round(place.height * height), kernel: 'lanczos3' })
    .greyscale()
    .normalise()
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width: w, height: h } = info
  const cut = mask ? await subjectMask(data, w, h, mask) : null

  const left = Math.round(place.x * width - w / 2)
  const top = Math.round(place.y * height - h / 2)
  const random = noise(source.object)
  const [lightX, lightY] = light.from
  const fade = place.fade ?? 0.06

  // 1. The subject, lit from one side.
  const subject = Buffer.alloc(width * height)
  for (let y = Math.max(0, top); y < Math.min(height, top + h); y += 1) {
    for (let x = Math.max(0, left); x < Math.min(width, left + w); x += 1) {
      const px = x - left
      const py = y - top
      const at = py * w + px
      const distance = Math.hypot((x / width - lightX) * 1.6, y / height - lightY)
      const lit = smooth(tone.black, tone.white, data[at] / 255) ** tone.gamma
      const reach = light.floor + (1 - light.floor) * (1 - smooth(light.near, light.far, distance))
      // The picture never ends in a straight line.
      const edge =
        smooth(0, fade, px / w) *
        smooth(0, fade, 1 - px / w) *
        smooth(0, fade, py / h) *
        smooth(0, fade, 1 - py / h)
      // What leaves the picture at the bottom goes into the dark, or it shines behind the status bar.
      const sunk = light.sinks ? 1 - smooth(light.sinks, 0.95, y / height) : 1
      subject[y * width + x] = Math.round(
        255 * lit * reach * edge * sunk * (cut ? cut[at] / 255 : 1),
      )
    }
  }

  // 2. The glow around everything that is lit, as in a long exposure. Small is enough, it is soft.
  const frame = { raw: { width, height, channels: 1 } }
  const glow = async (sigma) => {
    const small = await sharp(subject, frame)
      .resize(width / 4, height / 4)
      .blur(sigma / 4)
      .raw()
      .toBuffer()
    const channels = small.length / ((width / 4) * (height / 4))
    return sharp(small, { raw: { width: width / 4, height: height / 4, channels } })
      .resize(width, height, { kernel: 'cubic' })
      .extractChannel(0)
      .raw()
      .toBuffer()
  }
  const [tight, wide] = await Promise.all([glow(14), glow(90)])

  // 3. Shafts of light: a few slow waves over the angle, so that none has a hard edge.
  const waves = Array.from({ length: 7 }, (_, i) => [
    5 + i * 7.3,
    random() * 20,
    1 / (1 + i * 0.35),
  ])
  const total = waves.reduce((sum, [, , weight]) => sum + weight, 0)
  const shaft = (angle) =>
    waves.reduce(
      (sum, [speed, shift, weight]) => sum + weight * Math.sin(angle * speed + shift),
      0,
    ) / total

  const out = Buffer.alloc(width * height)
  const screen = (a, b) => 1 - (1 - a) * (1 - b)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x
      const u = x / width
      const v = y / height
      const dx = (u - lightX) * 1.6
      const dy = v - lightY
      const distance = Math.hypot(dx, dy)
      const beam = clamp(0.5 + 0.9 * shaft(Math.atan2(dx, dy + 0.25)))
      const air = light.haze * (1 - smooth(0, light.far, distance)) ** 1.6 * (0.35 + 0.65 * beam)
      const ground =
        light.ground * Math.exp(-(((u - place.x) / 0.17) ** 2) - ((v - light.horizon) / 0.055) ** 2)
      const covered = cut && x >= left && x < left + w && y >= top && y < top + h
      const behind = covered ? 1 - (0.75 * cut[(y - top) * w + (x - left)]) / 255 : 1
      let value = screen(subject[at] / 255, (air + ground) * behind)
      value = screen(value, (tight[at] / 255) * 0.35)
      value = screen(value, (wide[at] / 255) * 0.45)
      // The left side stays calm, because the rail and the list panel lie there.
      value *= 0.15 + 0.85 * smooth(0.06, 0.42, u)
      value += random() * 0.04 * (0.35 + value)
      out[at] = Math.round(clamp(value) * 255)
    }
  }

  const raw = { raw: { width, height, channels: 1 } }
  const full = await sharp(out, raw).webp({ quality: 62, effort: 5 }).toBuffer()
  const small = await sharp(out, raw)
    .extract({
      left: Math.max(0, Math.min(width - 976, Math.round(place.x * width) - 488)),
      top: 0,
      width: 976,
      height,
    })
    .resize(420, 620)
    .webp({ quality: 74 })
    .toBuffer()
  writeFileSync(`${target}${source.id}.webp`, full)
  writeFileSync(`${target}${source.id}-small.webp`, small)

  const dark = out.reduce((sum, value) => sum + (value < 31 ? 1 : 0), 0) / out.length
  const problems = [
    ...(dark < 0.7 ? [`only ${(dark * 100).toFixed(0)}% dark`] : []),
    ...(full.length > 250 * 1024 ? [`${(full.length / 1024).toFixed(0)} KB`] : []),
  ]
  console.log(
    `${source.id}: ${(dark * 100).toFixed(0)}% dark, ${(full.length / 1024).toFixed(0)} KB, sha256 ${sha256}${problems.length > 0 ? `  PROBLEM: ${problems.join(', ')}` : ''}`,
  )
  return problems.length === 0
}

const chosen = sources.filter(({ id }) => wanted.length === 0 || wanted.includes(id))
const results = await Promise.allSettled(chosen.map(build))
for (const { reason } of results) if (reason) console.error(String(reason))
process.exit(results.every(({ value }) => value === true) ? 0 : 1)

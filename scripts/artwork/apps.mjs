// Turns the logos of the apps, drawn as text in apps/, into packages/catalogue/logos, and shows
// them all in .review/apps.png. Usage: node scripts/artwork/apps.mjs
//
// 16 lines of 16 characters: "#" is a pixel, "+" a dim one, "." nothing.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const folder = (path) => fileURLToPath(new URL(path, import.meta.url))
const drawings = folder('./apps/')
const logos = folder('../../packages/catalogue/logos/')
const review = folder('../../.review/')
mkdirSync(logos, { recursive: true })
mkdirSync(review, { recursive: true })

const size = 16
/** Whole runs instead of single squares: smaller, and without hairlines between them. */
const pathOf = (lines, sign) =>
  lines
    .flatMap((line, y) =>
      [...line.matchAll(new RegExp(`\\${sign}+`, 'g'))].map(
        ({ index, 0: run }) => `M${index} ${y}h${run.length}v1h-${run.length}z`,
      ),
    )
    .join('')

const all = readdirSync(drawings).map((file) => {
  const lines = readFileSync(drawings + file, 'utf8')
    .trimEnd()
    .split('\n')
  if (lines.length !== size || lines.some((line) => !/^[.#+]{16}$/.test(line))) {
    throw new Error(`${file} is not 16 by 16`)
  }
  const dim = pathOf(lines, '+')
  const id = file.replace('.txt', '')
  const inside = `<path d="${pathOf(lines, '#')}"/>${dim && `<path opacity=".45" d="${dim}"/>`}`
  writeFileSync(
    `${logos}${id}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${inside}</svg>\n`,
  )
  return { id, inside }
})

const perRow = 9
const sheet = all
  .map(({ id, inside }, index) => {
    const x = (index % perRow) * 140 + 16
    const y = Math.floor(index / perRow) * 100 + 16
    const tile = (left, box, glyph) =>
      `<rect x="${x + left}" y="${y}" width="${box}" height="${box}" rx="12" fill="#fff" opacity=".1"/>
       <g transform="translate(${x + left + (box - glyph) / 2} ${y + (box - glyph) / 2}) scale(${glyph / size})" shape-rendering="crispEdges">${inside}</g>`
    return `${tile(0, 50, 32)}${tile(58, 40, 24)}<text x="${x}" y="${y + 68}" font-size="12" font-family="sans-serif">${id}</text>`
  })
  .join('')
const height = Math.ceil(all.length / perRow) * 100 + 16
await sharp(
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1270" height="${height}" fill="#f2f2f2"><rect width="100%" height="100%" fill="#14121c"/>${sheet}</svg>`,
  ),
)
  .png()
  .toFile(`${review}apps.png`)
console.log(`${all.length} logos`)

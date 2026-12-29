// Fails if a dependency has a licence that D07 and D59 do not allow.
import { execFileSync } from 'node:child_process'

const allowed = new Set([
  'MIT',
  'MIT-0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'ISC',
  'Apache-2.0',
  'CC0-1.0',
  'Unlicense',
  'OFL-1.1',
  'BlueOak-1.0.0',
])
// Named in docs/OPEN-SOURCE.md. Used as unchanged packages, never copied into our code.
const shippedExceptions = [/^@novnc\/novnc$/, /^@img\/sharp-libvips-/]
const toolExceptions = [
  /^@axe-core\/playwright$/,
  /^axe-core$/,
  /^lightningcss(-|$)/,
  /^argparse$/,
  /^caniuse-lite$/,
]

const fits = (licence) =>
  licence
    .replace(/[()]/g, '')
    .split(' OR ')
    .some((option) => option.split(' AND ').every((part) => allowed.has(part.trim())))

const matches = (rules, name) => rules.some((rule) => rule.test(name))

const list = (...flags) => {
  const output = execFileSync('pnpm', ['licenses', 'list', '--json', '--recursive', ...flags], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return Object.entries(JSON.parse(output)).flatMap(([licence, packages]) =>
    packages.map(({ name }) => ({ licence, name })),
  )
}

const all = list()
if (all.length === 0) {
  console.error('No packages found. Run pnpm install first.')
  process.exit(1)
}

const problems = [
  ...all
    .filter(({ licence }) => !fits(licence))
    .filter(({ name }) => !matches([...shippedExceptions, ...toolExceptions], name))
    .map(({ name, licence }) => `${name}: ${licence} is not allowed`),
  ...list('--prod')
    .filter(({ name }) => matches(toolExceptions, name))
    .map(({ name, licence }) => `${name}: ${licence} is allowed for tools only, but is shipped`),
]

if (problems.length > 0) {
  console.error('Licences that D07 and D59 do not allow:')
  for (const problem of problems) console.error(`  ${problem}`)
  process.exit(1)
}
console.log(`${all.length} packages, all licences allowed.`)

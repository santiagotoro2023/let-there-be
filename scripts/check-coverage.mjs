// Nothing an app can do or lets one set may be forgotten (D73): every name that a script read from
// the app's source needs a line in docs/coverage/<app>.md, with a place or a reason, and a state.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const folder = fileURLToPath(new URL('../docs/coverage/', import.meta.url))
const states = ['done', 'next', 'missing', 'same', 'impossible', 'original only']
/** Which heading of the list belongs to which part of the data. */
const headings = {
  calls: 'Calls',
  parameters: 'Parameters of a model',
  chat: 'What a chat can be told',
  create: 'What a new model can be told',
  environment: 'Settings of the server',
  interface: 'The server',
  peer: 'A device',
  commands: 'The command line',
  refused: 'What cannot be written here',
}
const faults = []

for (const file of readdirSync(folder).filter((name) => name.endsWith('.json'))) {
  const app = file.replace('.json', '')
  const list = `${folder}${app}.md`
  if (!existsSync(list)) {
    faults.push(`${app}: no list docs/coverage/${app}.md`)
    continue
  }
  const { version, ...parts } = JSON.parse(readFileSync(`${folder}${file}`, 'utf8'))
  const text = readFileSync(list, 'utf8')
  if (!text.includes(`Version ${version}.`)) faults.push(`${app}: the list is not about ${version}`)
  for (const [part, names] of Object.entries(parts)) {
    const heading = headings[part]
    const section = text.split(/^## /m).find((one) => one.startsWith(`${heading}\n`))
    if (!heading || !section) {
      faults.push(`${app}: no heading for "${part}"`)
      continue
    }
    const rows = [...section.matchAll(/^\| `([^`]+)`\s*\|(.*)\|$/gm)].map(([, name, rest]) => ({
      name,
      cells: rest.split('|').map((cell) => cell.trim()),
    }))
    for (const name of names) {
      const count = rows.filter((row) => row.name === name).length
      if (count !== 1) faults.push(`${app}, ${heading}: ${name} has ${String(count)} lines`)
    }
    for (const { name, cells } of rows) {
      const [what, place, state] = cells
      if (!names.includes(name)) faults.push(`${app}, ${heading}: ${name} does not exist`)
      if (cells.length !== 3 || !what || !place) {
        faults.push(`${app}, ${heading}: ${name} needs what it does and a place or a reason`)
      }
      if (!states.includes(state)) faults.push(`${app}, ${heading}: ${name} has no known state`)
    }
  }
}

if (faults.length > 0) {
  console.error(faults.join('\n'))
  process.exit(1)
}
console.log('ok: every call and setting has its line')

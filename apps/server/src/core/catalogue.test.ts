import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { connectors } from '../connectors/index.ts'
import { readCatalogue } from './catalogue.ts'

const root = join(import.meta.dirname, '../../../..')
const all = readCatalogue()

describe('CATALOGUE: the files of the apps', () => {
  it('are there for every app the plan names', () => {
    const plan = readFileSync(join(root, 'docs/CATALOGUE.md'), 'utf8')
    const section = (from: string, to: string) =>
      plan.slice(plan.indexOf(from), plan.indexOf(to, plan.indexOf(from)))
    const listed = [
      section('## Core', '## Wave 1').split('\n\n')[1] ?? '',
      section('## Wave 1', '**Vaultwarden').split('\n\n')[1] ?? '',
      ...[...section('| Category | Apps', '## Categories').matchAll(/^\| [^|]+ \| ([^|]+) \|$/gm)]
        .map(([, apps = '']) => apps)
        .filter((apps) => apps !== 'Apps' && !apps.startsWith('---')),
    ]
      .flatMap((line) => line.replaceAll(/\([^)]*\)/g, '').split(','))
      .map((name) => name.replace(/\.$/, '').trim())
    expect(listed.length).toBeGreaterThan(90)
    const names = new Set(all.map(({ name }) => name))
    const known = (name: string) => names.has(name) || all.some((one) => one.name.includes(name))
    expect(listed.filter((name) => !known(name))).toEqual([])
  })

  it.each(all.map(({ id, summary }) => [id, summary] as const))(
    '%s has a logo and says what it does in both languages',
    (id, { en, de }) => {
      expect(existsSync(join(root, `packages/catalogue/logos/${id}.svg`))).toBe(true)
      expect(en).not.toBe(de)
      expect(`${en}${de}`).not.toMatch(/[ß!]|\.$/)
    },
  )

  it('promise no recipe and no pages that do not exist yet', () => {
    const own = connectors.map(({ id }) => id).filter((id) => id !== 'tile')
    expect(all.filter(({ level }) => level !== 'tile').map(({ id }) => id)).toEqual(own)
    expect(all.filter(({ install }) => install)).toEqual([])
  })
})

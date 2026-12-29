import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { de } from './de'
import { deLater } from './deLater'
import { en } from './en'
import { enLater } from './enLater'

interface Tree {
  readonly [key: string]: string | Tree
}

const flat = (tree: Tree, path = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[path + key, value]] : flat(value, `${path}${key}.`),
  )

const english = flat({ ...en, ...enLater })
const german = flat({ ...de, ...deLater })
const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort()

describe('texts', () => {
  it('German never uses the letter eszett', () => {
    expect(german.filter(([, text]) => text.includes('\u00df'))).toEqual([])
  })

  it('German says du, never Sie', () => {
    // "Sie" at the start of a sentence can also mean "they" or "she", so only the forms that cannot.
    expect(german.filter(([, text]) => /\b(Ihnen|Ihre?[mnrs]?)\b|\w+en Sie\b/.test(text))).toEqual(
      [],
    )
  })

  it('both languages fill in the same values', () => {
    const inGerman = new Map(german)
    const different = english.filter(
      ([key, text]) => String(placeholders(text)) !== String(placeholders(inGerman.get(key) ?? '')),
    )
    expect(different).toEqual([])
  })

  it('nothing is empty, shouts or uses a banned phrase', () => {
    const banned = /!|Oops|Welcome back|Something went wrong|Are you sure|Successfully|Seamless|^$/i
    expect([...english, ...german].filter(([, text]) => banned.test(text))).toEqual([])
  })

  it('the first page asks for none that comes later', () => {
    const seen = new Map<string, string>()
    const follow = (file: string): void => {
      if (seen.has(file)) return
      const code = readFileSync(file, 'utf8')
      seen.set(file, code)
      for (const [, path = ''] of code.matchAll(
        /^(?:import|export)\s(?!type\b)[^'"()]*?['"](\.[^'"]+)['"]/gm,
      )) {
        const base = join(dirname(file), path)
        const found = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find(
          (one) => /\.tsx?$/.test(one) && existsSync(one),
        )
        if (found) follow(found)
      }
    }
    follow(join(import.meta.dirname, '../main.tsx'))
    // The first page itself has to be among them, or this looks at nothing.
    expect([...seen.keys()].some((file) => file.endsWith('HomePage.tsx'))).toBe(true)
    const later = new RegExp(`['\`"](?:${Object.keys(enLater).join('|')})\\.[\\w$]`)
    expect([...seen].filter(([, code]) => later.test(code)).map(([file]) => file)).toEqual([])
  })

  it('none is left behind by a page that is gone', () => {
    const root = join(import.meta.dirname, '..')
    const code = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file) && !file.startsWith('i18n'))
      .map((file) => readFileSync(join(root, file), 'utf8'))
      .join('\n')
    // `apps.level.${level}` stands for every text below that place.
    const asked = [...code.matchAll(/['`]([a-z]\w*\.[^'`\s]*(?:\$\{[^`]*)?)['`]/gi)].map(
      ([, key = '']) =>
        key
          .split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/)
          .map((part) => part.replaceAll('.', '\\.'))
          .join('[\\w.-]+'),
    )
    const used = new RegExp(`^(?:${[...new Set(asked)].join('|')})(?:_one|_other)?$`)
    expect(english.map(([key]) => key).filter((key) => !used.test(key))).toEqual([])
  })
})

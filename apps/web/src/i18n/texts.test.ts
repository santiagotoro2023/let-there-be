import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

interface Tree {
  readonly [key: string]: string | Tree
}

const flat = (tree: Tree, path = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[path + key, value]] : flat(value, `${path}${key}.`),
  )

const english = flat(en)
const german = flat(de)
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

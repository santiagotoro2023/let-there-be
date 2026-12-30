import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const folder = join(import.meta.dirname, '..')
const read = (pattern: string) =>
  globSync(pattern, { cwd: folder }).map((file) => ({
    file,
    text: readFileSync(join(folder, file), 'utf8'),
  }))

/** Base UI sets these on its parts by itself. */
const fromOutside = /^--(?:active-tab|anchor|available)-/

// A browser drops the whole line with a value that does not exist, and says nothing.
it('every value that a style uses exists', () => {
  const styles = read('**/*.css')
  const all = [...styles, ...read('**/*.{ts,tsx}')].map(({ text }) => text).join('\n')
  const known = new Set([...all.matchAll(/(--[a-z][\w-]*)['"]?\]?\s*:/g)].map(([, name]) => name))
  const unknown = styles.flatMap(({ file, text }) =>
    [...text.matchAll(/var\((--[\w-]+)/g)]
      .map(([, name = '']) => name)
      .filter((name) => !known.has(name) && !fromOutside.test(name))
      .map((name) => `${file}: ${name}`),
  )
  expect(styles.length).toBeGreaterThan(20)
  expect(unknown).toEqual([])
})
